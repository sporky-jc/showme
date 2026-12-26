import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import reducers from "../reducers";
import { API } from "../api";
import { setupInterceptors } from "../api/interceptors";
import type { OwnSentence } from "../api/types";
import { fakeNetwork } from "../test/testUtils";
import type { Outcome, Respond } from "../test/testUtils";
import { createSentence, editSentences, getUserSentences, pickFrame } from "./usersentences";

afterEach(() => {
  delete window.earlyRequests;
  delete window.earlyRequestsFor;
});

describe("getUserSentences", () => {
  it("never puts one student's sentences in front of the next on a shared device", async () => {
    // Ada's sentences are on their way when she signs out and Ben signs in
    let arrive: (answer: Response) => void = () => {};
    window.earlyRequests = { "/MyPage": new Promise<Response>((resolve) => (arrive = resolve)) };
    window.earlyRequestsFor = { "/MyPage": "ada-1" };
    const store = configureStore({
      reducer: reducers,
      preloadedState: { user: { id: "ada-1", firstName: "Ada", isAdmin: false } },
    });

    const loading = store.dispatch(getUserSentences());
    store.dispatch({ type: "LOGOUT" });
    store.dispatch({ type: "FIND_USER", payload: { id: "ben-1", firstName: "Ben", isAdmin: false } });
    arrive(new Response(JSON.stringify([{ _id: "1", title: "day1", show: "Ada's words" }])));

    expect(await loading).toBe(false);
    expect(store.getState().usersentences).toEqual([]);
  });
});

// index.html may have asked for the list before the app's code was here: a
// refusal it got counts just the same
it("a refused early request asks who is signed in, without asking for the list again", async () => {
  const refused = { message: "Someone else is signed in here now.", wrongWriter: true };
  window.earlyRequests = { "/MyPage": Promise.resolve(new Response(JSON.stringify(refused), { status: 403 })) };
  window.earlyRequestsFor = { "/MyPage": "ada-1" };
  const before = API.defaults.adapter;
  const asked: (string | undefined)[] = [];
  API.defaults.adapter = fakeNetwork((config) => {
    asked.push(config.url);
    return { status: 200, data: { id: "ben-1", firstName: "Ben", isAdmin: false, loginAge: 5 } };
  });
  const store = configureStore({
    reducer: reducers,
    preloadedState: { user: { id: "ada-1", firstName: "Ada", isAdmin: false } },
  });

  expect(await store.dispatch(getUserSentences())).toBe(false);

  expect(asked).toEqual(["/Login"]);
  expect(store.getState().user.id).toBe("ben-1");
  expect(store.getState().session.letIn).not.toBe("ben-1");
  API.defaults.adapter = before;
});

// A save whose answer comes late: it goes in the list on the screen only if
// its student is still the one there
describe("a late save", () => {
  const ada = { id: "ada-1", firstName: "Ada", isAdmin: false } as const;
  const ben = { id: "ben-1", firstName: "Ben", isAdmin: false } as const;
  const sentence = (_id: string, show: string) => ({ _id, title: "day1", show }) as OwnSentence;
  const adas = sentence("a1", "Ada's words");
  const bens = sentence("b1", "Ben's words");
  const adapter = API.defaults.adapter;
  afterEach(() => {
    API.defaults.adapter = adapter;
  });

  const start = (respond: Respond, usersentences: OwnSentence[] = []) => {
    API.defaults.adapter = fakeNetwork(respond);
    return configureStore({ reducer: reducers, preloadedState: { user: ada, usersentences } });
  };
  const benSignsIn = (store: ReturnType<typeof start>) => {
    store.dispatch({ type: "LOGOUT" });
    store.dispatch({ type: "FIND_USER", payload: ben });
    store.dispatch({ type: "FETCH_ALL", payload: [bens] });
  };
  const saves = [
    ["a new sentence", () => createSentence({ title: "day1", show: "Ada's words" }), []],
    ["an edit", () => editSentences({ title: "day1", show: "Ada's words" }), [sentence("a1", "Before")]],
    ["a picked frame", () => pickFrame("a1", "coral" as never), [sentence("a1", "Before")]],
  ] as const;

  it.each(saves)("%s shows in its own student's list", async (_, save, before) => {
    const store = start(() => ({ status: 200, data: adas }), [...before]);
    expect(await store.dispatch(save())).toEqual({ kind: "saved", sentence: adas });
    expect(store.getState().usersentences).toEqual([adas]);
  });

  it.each(saves)("%s stays out of the next student's list", async (_, save, before) => {
    let arrive: (outcome: Outcome) => void = () => {};
    const store = start(() => new Promise((resolve) => (arrive = resolve)), [...before]);
    const saving = store.dispatch(save());
    await new Promise((later) => setTimeout(later));
    benSignsIn(store);
    arrive({ status: 200, data: adas });

    // It was saved, so Ada's draft can go
    expect(await saving).toEqual({ kind: "saved", sentence: adas });
    expect(store.getState().usersentences).toEqual([bens]);
  });

  it("a new sentence isn't kept for whoever signs in next, when nobody is", async () => {
    let arrive: (outcome: Outcome) => void = () => {};
    const store = start(() => new Promise((resolve) => (arrive = resolve)));
    const saving = store.dispatch(saves[0][1]());
    await new Promise((later) => setTimeout(later));
    store.dispatch({ type: "LOGOUT" });
    arrive({ status: 200, data: adas });
    await saving;
    expect(store.getState().usersentences).toEqual([]);
  });

  it("a day already sent shows the student the sentence there", async () => {
    const store = start((config) => (config.method === "post" ? 409 : { status: 200, data: [adas] }));
    expect(await store.dispatch(saves[0][1]())).toEqual({ kind: "already-sent", sentence: adas });
    expect(store.getState().usersentences).toEqual([adas]);
  });

  // A kid's page finds out, and gets them back in, on the next press
  it("a kid's day already sent says only that when someone else is signed in by then", async () => {
    const store = start((config) =>
      config.method === "post" ? 409 : { status: 403, data: { message: "Someone else is signed in here now.", wrongWriter: true } }
    );
    store.dispatch({ type: "FIND_USER", payload: { ...store.getState().user, role: "kid" } as never });
    expect(await store.dispatch(saves[0][1]())).toEqual({ kind: "already-sent" });
  });

  // Only a Google student's page waits for a new sign-in here
  it("a kid's day already sent signs them out when their hour runs out right then", async () => {
    const store = start((config) => (config.method === "post" ? 409 : 401));
    store.dispatch({ type: "FIND_USER", payload: { ...store.getState().user, role: "kid" } as never });
    const rule = setupInterceptors(store);
    onTestFinished(() => API.interceptors.response.eject(rule));
    expect(await store.dispatch(saves[0][1]())).toEqual({ kind: "already-sent" });
    expect(store.getState().user).toEqual({});
  });

  // Someone signed in from another tab between the two requests: the page
  // mustn't turn into theirs, or the student's words would be gone
  it("a day already sent stays the student's page when someone else is signed in by then", async () => {
    const asked: string[] = [];
    const store = start((config) => {
      asked.push(`${config.method} ${config.url} ${config.headers.get("X-Page-Of") ?? ""}`.trim());
      if (config.method === "post") return 409;
      return { status: 403, data: { message: "Someone else is signed in here now.", wrongWriter: true } };
    });
    const rule = setupInterceptors(store);
    onTestFinished(() => API.interceptors.response.eject(rule));
    expect(await store.dispatch(saves[0][1]())).toEqual({ kind: "sign-in-needed", why: "other" });
    expect(asked).toEqual(["post /MyPage", "get /MyPage ada-1"]);
    expect(store.getState().user).toEqual(ada);
  });

  it.each(["post", "get"])("a day already sent shows the next student nothing (they came during the %s)", async (when) => {
    const store = start((config) => {
      if (config.method === when) benSignsIn(store);
      return config.method === "post" ? 409 : { status: 200, data: [adas] };
    });
    expect(await store.dispatch(saves[0][1]())).toEqual({ kind: "already-sent" });
    expect(store.getState().usersentences).toEqual([bens]);
  });
});
