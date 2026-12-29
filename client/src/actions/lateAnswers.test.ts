import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import type { AxiosResponse } from "axios";
import reducers from "../reducers";
import { API } from "../api";
import { setupInterceptors } from "../api/interceptors";
import { forgetLetIn } from "../gate";
import type { UserState } from "../reducers/user";
import type { AppThunk } from "../reducers/types";
import { fakeNetwork } from "../test/testUtils";
import { checkSession, fetchUser, logoutUser, markRefresherSeen } from "./user";

// An answer the page was still waiting for when the student logged out never
// brings them back, nor takes the place of whoever signed in since. Real
// store, reducers and API; the network answers only when the test says so.
const mia = { id: "mia-1", firstName: "Mia", isAdmin: false } as const;
const ben = { id: "ben-1", firstName: "Ben", isAdmin: false } as const;

let answer: Record<string, (data?: unknown) => void>;
const startApp = (user: UserState) => {
  answer = {};
  API.defaults.adapter = (config) =>
    new Promise((resolve) => {
      answer[config.url!] = (data = {}) =>
        resolve({ data, status: 200, statusText: "OK", headers: {}, config } as AxiosResponse);
    });
  return configureStore({ reducer: reducers, preloadedState: { user } });
};
type Store = ReturnType<typeof startApp>;
const asked = (url: string) => vi.waitFor(() => expect(answer[url]).toBeDefined());
const logOut = async (store: Store) => {
  const leaving = store.dispatch(logoutUser());
  await asked("/Logout");
  answer["/Logout"]();
  await leaving;
  expect(store.getState().user).toEqual({});
};

beforeEach(forgetLetIn);
const adapter = API.defaults.adapter;
afterEach(() => {
  API.defaults.adapter = adapter;
});

const SEEN = "/Login/refreshers/senses";
const waits: [string, string, () => AppThunk<Promise<unknown>>, object][] = [
  ["a refresher was seen", SEEN, () => markRefresherSeen("senses"), { ...mia, seenRefreshers: ["senses"] }],
  ["the check after a save", "/Login", () => fetchUser(), { ...mia, loginAge: 5 }],
  ["the check as the page opens", "/Login", () => checkSession(), { ...mia, loginAge: 5 }],
];

describe.each(waits)("%s", (_, url, ask, late) => {
  it("doesn't bring back a student who logged out meanwhile", async () => {
    const store = startApp(mia);
    const waiting = store.dispatch(ask());
    await asked(url);
    await logOut(store);
    answer[url](late);
    await waiting;
    expect(store.getState().user).toEqual({});
    expect(store.getState().session.letIn).toBeUndefined();
  });

  it("doesn't take the place of the student who signed in since", async () => {
    const store = startApp(mia);
    const waiting = store.dispatch(ask());
    await asked(url);
    await logOut(store);
    store.dispatch({ type: "FIND_USER", payload: ben });
    answer[url](late);
    await waiting;
    expect(store.getState().user).toEqual(ben);
    expect(store.getState().session.letIn).toBeUndefined();
  });

  it("still brings fresh details of the same student", async () => {
    const store = startApp(mia);
    const waiting = store.dispatch(ask());
    await asked(url);
    answer[url]({ ...late, firstName: "Mia (fresh)" });
    await waiting;
    expect(store.getState().user.firstName).toBe("Mia (fresh)");
  });
});

// Another tab may have signed someone else in: the page follows
it.each<[string, () => AppThunk<Promise<unknown>>]>([
  ["a kept page that comes back", () => fetchUser()],
  ["the page as it opens", () => checkSession()],
])("%s shows whoever is signed in now", async (_, ask) => {
  const store = startApp(mia);
  const waiting = store.dispatch(ask());
  await asked("/Login");
  answer["/Login"](ben);
  await waiting;
  expect(store.getState().user).toEqual(ben);
});

// The one check where the person on the screen is meant to change. An older
// request's 401 may log out what was there while it waits
it("a sign-in shows the new student, even when a log-out crosses it", async () => {
  const store = startApp(mia);
  const waiting = store.dispatch(fetchUser(true));
  await asked("/Login");
  store.dispatch({ type: "LOGOUT" });
  answer["/Login"]({ ...ben, loginAge: 1 });
  await waiting;
  expect(store.getState().user).toEqual(ben);
  expect(store.getState().session.letIn).toBe("ben-1");
});

// In another tab: one browser, one login
it("a refresher seen never turns the page into someone else's who signed in meanwhile", async () => {
  const store = startApp(mia);
  const waiting = store.dispatch(markRefresherSeen("senses"));
  await asked(SEEN);
  answer[SEEN]({ ...ben, seenRefreshers: ["senses"] });
  await waiting;
  expect(store.getState().user).toEqual({ ...mia, seenRefreshers: ["senses"] });
});

// ...and it says whose page it is, so the server doesn't save it on them. The
// refusal is quiet: the student asked for nothing, so nothing is asked of them
it("a refresher seen says whose page it is, and a refusal changes nothing on it", async () => {
  const store = startApp(mia);
  const asked: [string | undefined, unknown][] = [];
  API.defaults.adapter = fakeNetwork((config) => {
    asked.push([config.url, config.headers.get("X-Page-Of")]);
    return { status: 403, data: { message: "Someone else is signed in here now.", wrongWriter: true } };
  });
  const rule = setupInterceptors(store);
  await store.dispatch(markRefresherSeen("senses"));
  API.interceptors.response.eject(rule);
  expect(asked).toEqual([[SEEN, mia.id]]);
  expect(store.getState().user).toEqual({ ...mia, seenRefreshers: ["senses"] });
});
