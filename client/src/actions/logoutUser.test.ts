import { afterEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import reducers from "../reducers";
import { API } from "../api";
import { setupInterceptors } from "../api/interceptors";
import { logoutUser } from "./user";
import { fakeNetwork } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// Real store, reducers, API instance and interceptor; only the network is pretend
let interceptorId: number;
const signedInStore = (logOut: Outcome) => {
  const store = configureStore({
    reducer: reducers,
    preloadedState: { user: { id: "g-maya", firstName: "Maya" } },
  });
  API.defaults.adapter = vi.fn(fakeNetwork((config) => (config.url === "/Logout" ? logOut : 404)));
  interceptorId = setupInterceptors(store);
  return store;
};

afterEach(() => {
  API.interceptors.response.eject(interceptorId);
  vi.restoreAllMocks();
});

describe("logoutUser", () => {
  it("answers logged out when the server says so", async () => {
    const store = signedInStore(200);
    expect(await store.dispatch(logoutUser())).toBe(true);
    expect(store.getState().user).toEqual({});
  });

  // 401: the server says nobody is signed in, so the cookie no longer works
  it("answers logged out when the session had already run out", async () => {
    const store = signedInStore(401);
    expect(await store.dispatch(logoutUser())).toBe(true);
    expect(store.getState().user).toEqual({});
  });

  it.each([["the server fails", 500 as Outcome], ["the server can't be reached", "offline" as Outcome]])(
    "answers failed and keeps them signed in when %s",
    async (_why, answer) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const store = signedInStore(answer);
      expect(await store.dispatch(logoutUser())).toBe(false);
      expect(store.getState().user).toEqual({ id: "g-maya", firstName: "Maya" });
    }
  );
});
