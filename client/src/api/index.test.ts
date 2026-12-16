import { afterEach, describe, expect, it, vi } from "vitest";
import { API, fetchApprovedSentences, fetchOwnSentencesAtStart, fetchUserSentences, forgetOwnSentencesOnSignOut } from "./index";
import { configureStore } from "@reduxjs/toolkit";
import reducers from "../reducers";
import { fakeNetwork } from "../test/testUtils";
import type { Respond } from "../test/testUtils";

// On a fresh load of the collection page, index.html asks for the sentences
// before the app's code has even downloaded (see vite.config.ts), and leaves
// the request in window.earlyRequests for the app to pick up.

const sentences = [{ _id: "1", tell: "It is cold outside." }];

// What fetch() hands back, reduced to the parts the app reads
const answer = (status: number, data: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  }) as Partial<Response> as Response;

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

  it.each([
    ["the server answered with an error", () => Promise.resolve(answer(500, { message: "down" }))],
    ["there was no answer at all (offline)", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("asks again the usual way when %s", async (_, early) => {
    window.earlyRequests = { "/Collections": early() };
    const adapter = network(() => ({ status: 200, data: sentences }));

    const { data } = await fetchApprovedSentences();

    expect(data).toEqual(sentences);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("still reports a failure the usual way if asking again fails too", async () => {
    window.earlyRequests = { "/Collections": Promise.resolve(answer(500, {})) };
    network(() => 500);

    await expect(fetchApprovedSentences()).rejects.toMatchObject({
      response: { status: 500 },
    });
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

  it("asks again the usual way when it failed (an old login), which reports the 401 as usual", async () => {
    startedFor("kid-1", Promise.resolve(answer(401, { message: "Sign in again" })));
    network(() => 401);

    await expect(fetchOwnSentencesAtStart("kid-1")).rejects.toMatchObject({ response: { status: 401 } });
  });

  it("isn't used by the reload after a save", async () => {
    startedFor("kid-1", Promise.resolve(answer(200, mine)));
    const adapter = network(() => ({ status: 200, data: [] }));

    const { data } = await fetchUserSentences();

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
});
