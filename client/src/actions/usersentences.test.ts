import { afterEach, describe, expect, it } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import reducers from "../reducers";
import { getUserSentences } from "./usersentences";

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
