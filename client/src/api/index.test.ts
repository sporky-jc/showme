import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { API, fetchApprovedSentences, fetchOwnSentencesAtStart, fetchUserSentences, forgetOwnSentencesOnSignOut } from "./index";
import { configureStore } from "@reduxjs/toolkit";
import reducers from "../reducers";
import { setupInterceptors } from "./interceptors";
import { fakeNetwork } from "../test/testUtils";
import type { Respond } from "../test/testUtils";

// On a fresh load of the collection page, index.html asks for the sentences
// before the app's code has even downloaded (see vite.config.ts), and leaves
// the request in window.earlyRequests for the app to pick up.

const sentences = [{ _id: "1", tell: "It is cold outside." }];

// What fetch() hands back
const answer = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });

// The pretend network for the app's own requests; records each one
const network = (respond: Respond) => {
  const adapter = vi.fn(fakeNetwork(respond));
  API.defaults.adapter = adapter;
  return adapter;
};

afterEach(() => {
  delete window.earlyRequests;
  delete window.earlyRequestsFor;
});

describe("fetchApprovedSentences", () => {
  it("uses the answer index.html already asked for", async () => {
    window.earlyRequests = { "/Collections": Promise.resolve(answer(200, sentences)) };
    const adapter = network(() => ({ status: 200, data: [] }));

    const { data } = await fetchApprovedSentences();

    expect(data).toEqual(sentences);
    expect(adapter).not.toHaveBeenCalled();
  });

  it("uses it only once: coming back to the page asks the server again", async () => {
    window.earlyRequests = { "/Collections": Promise.resolve(answer(200, sentences)) };
    const newer = [...sentences, { _id: "2", tell: "It is hot outside." }];
    const adapter = network(() => ({ status: 200, data: newer }));

    await fetchApprovedSentences();
    const { data } = await fetchApprovedSentences();

    expect(data).toEqual(newer);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("asks again the usual way when there was no answer at all (offline)", async () => {
    window.earlyRequests = { "/Collections": Promise.reject(new TypeError("Failed to fetch")) };
    const adapter = network(() => ({ status: 200, data: sentences }));

    const { data } = await fetchApprovedSentences();

    expect(data).toEqual(sentences);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("reports a server error the usual way, without asking a second time", async () => {
    window.earlyRequests = { "/Collections": Promise.resolve(answer(500, { message: "down" })) };
    const adapter = network(() => ({ status: 200, data: sentences }));

    await expect(fetchApprovedSentences()).rejects.toMatchObject({
      response: { status: 500, data: { message: "down" } },
    });
    expect(adapter).not.toHaveBeenCalled();
  });

  it("asks the server when index.html didn't (arriving from another page)", async () => {
    const adapter = network(() => ({ status: 200, data: sentences }));

    const { data } = await fetchApprovedSentences();

    expect(data).toEqual(sentences);
    expect(adapter).toHaveBeenCalledTimes(1);
  });
});

// A kid's own sentences: on a fresh load of Today, Write or My sentences,
// index.html asks for them when this browser remembers a kid, and notes
// which kid (see earlyStart.ts)
describe("fetchOwnSentencesAtStart", () => {
  const mine = [{ _id: "1", title: "day1", show: "My words" }];
  const startedFor = (kid: string, early: Promise<Response>) => {
    window.earlyRequests = { "/MyPage": early };
    window.earlyRequestsFor = { "/MyPage": kid };
  };

  it("uses the answer index.html asked for this kid, without asking again", async () => {
    startedFor("kid-1", Promise.resolve(answer(200, mine)));
    const adapter = network(() => ({ status: 200, data: [] }));

    const { data } = await fetchOwnSentencesAtStart("kid-1");

    expect(data).toEqual(mine);
    expect(adapter).not.toHaveBeenCalled();
  });

  it.each([
    ["when index.html didn't ask", () => {}],
    ["when index.html's got no answer", () => startedFor("kid-1", Promise.reject(new Error("offline")))],
    ["when index.html's was for another kid", () => startedFor("kid-2", Promise.resolve(answer(200, mine)))],
  ])("says whose page is asking, %s", async (_, begin) => {
    begin();
    const adapter = network(() => ({ status: 200, data: [] }));

    await fetchOwnSentencesAtStart("kid-1");

    expect(adapter).toHaveBeenCalledTimes(1);
    expect(adapter.mock.calls[0][0].headers.get("X-Page-Of")).toBe("kid-1");
  });

  it("never uses one asked for another kid, and throws it away", async () => {
    startedFor("kid-1", Promise.resolve(answer(200, mine)));
    const adapter = network(() => ({ status: 200, data: [] }));

    const { data } = await fetchOwnSentencesAtStart("kid-2");

    expect(data).toEqual([]);
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(window.earlyRequests?.["/MyPage"]).toBeUndefined();
    expect(window.earlyRequestsFor?.["/MyPage"]).toBeUndefined();
  });

  it("uses it only once: loading again asks the server", async () => {
    startedFor("kid-1", Promise.resolve(answer(200, mine)));
    const adapter = network(() => ({ status: 200, data: [] }));

    await fetchOwnSentencesAtStart("kid-1");
    const { data } = await fetchOwnSentencesAtStart("kid-1");

    expect(data).toEqual([]);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("reports a 401 (an old login) the usual way, so signing in again can happen", async () => {
    startedFor("kid-1", Promise.resolve(answer(401, { message: "Sign in again" })));
    const adapter = network(() => ({ status: 200, data: mine }));

    const failed = await fetchOwnSentencesAtStart("kid-1").catch((error: unknown) => error);

    expect(failed).toMatchObject({ response: { status: 401 } });
    expect(adapter).not.toHaveBeenCalled();
    // Sending it again after signing in again really asks the server
    const { config } = failed as { config: Parameters<typeof API.request>[0] };
    const { data } = await API.request(config);
    expect(data).toEqual(mine);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("signs the student out on an early 401, as asking would have, without asking again", async () => {
    startedFor("kid-1", Promise.resolve(answer(401, { message: "Sign in again" })));
    const adapter = network(() => ({ status: 200, data: mine }));
    const store = configureStore({
      reducer: reducers,
      preloadedState: { user: { id: "kid-1", firstName: "Ada", isAdmin: false } },
    });
    const interceptorId = setupInterceptors(store);
    onTestFinished(() => API.interceptors.response.eject(interceptorId));

    await expect(fetchOwnSentencesAtStart("kid-1")).rejects.toMatchObject({ response: { status: 401 } });

    expect(store.getState().user).toEqual({});
    expect(adapter).not.toHaveBeenCalled();
  });

  it("isn't used by the reload after a save", async () => {
    startedFor("kid-1", Promise.resolve(answer(200, mine)));
    const adapter = network(() => ({ status: 200, data: [] }));

    const { data } = await fetchUserSentences("kid-1", true);

    expect(data).toEqual([]);
    expect(adapter).toHaveBeenCalledTimes(1);
  });
});

// An answer index.html asked for that no page used must not stay on the page
// after its student signs out, where the next one could find it
describe("forgetOwnSentencesOnSignOut", () => {
  it("throws away a student's unused early answer when they sign out", () => {
    const store = configureStore({
      reducer: reducers,
      preloadedState: { user: { id: "kid-1", firstName: "Ada", isAdmin: false } },
    });
    forgetOwnSentencesOnSignOut(store);
    window.earlyRequests = { "/MyPage": Promise.resolve(answer(200, [])), "/features": Promise.resolve(answer(200, {})) };
    window.earlyRequestsFor = { "/MyPage": "kid-1" };

    store.dispatch({ type: "FETCH_FEATURES", payload: { senseHighlights: false, senseCoach: false, classCodes: false } });
    expect(window.earlyRequests["/MyPage"]).toBeDefined();

    store.dispatch({ type: "LOGOUT" });
    expect(window.earlyRequests["/MyPage"]).toBeUndefined();
    expect(window.earlyRequestsFor["/MyPage"]).toBeUndefined();
    // Others' early answers aren't anyone's own: they stay
    expect(window.earlyRequests["/features"]).toBeDefined();
  });

  it("keeps it while the page starts, before the remembered login is back", () => {
    // A fresh page starts with nobody signed in until the saved login is
    // restored: that isn't signing out
    const store = configureStore({ reducer: reducers });
    forgetOwnSentencesOnSignOut(store);
    window.earlyRequests = { "/MyPage": Promise.resolve(answer(200, [])) };
    window.earlyRequestsFor = { "/MyPage": "kid-1" };

    store.dispatch({ type: "FETCH_FEATURES", payload: { senseHighlights: false, senseCoach: false, classCodes: false } });
    store.dispatch({ type: "FIND_USER", payload: { id: "kid-1", firstName: "Ada", isAdmin: false } });

    expect(window.earlyRequests["/MyPage"]).toBeDefined();
    expect(window.earlyRequestsFor["/MyPage"]).toBe("kid-1");
  });
});
