import signUpCheckKey from "./reducers/signUpCheckKey";
import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { getFeatures } from "./actions/features";
import { NO_FEATURES, useFeature, type Feature } from "./features";
import reducer from "./reducers/features";
import { renderWithApp } from "./test/testUtils";

// Feature flags: everything is off unless the backend says it's on
const Shows = ({ name }: { name: Feature }) => <p>{useFeature(name) ? "on" : "off"}</p>;

describe("features", () => {
  it("has every feature off to begin with", () => {
    renderWithApp(<Shows name="senseHighlights" />);
    expect(screen.getByText("off")).toBeInTheDocument();
  });

  it("turns on what the backend says is on", async () => {
    const { store } = renderWithApp(<Shows name="senseCoach" />, {
      respond: (config) =>
        config.url === "/features" ? { status: 200, data: { senseHighlights: false, senseCoach: true } } : 200,
    });
    await store.dispatch(getFeatures());

    await waitFor(() => expect(screen.getByText("on")).toBeInTheDocument());
    expect(store.getState().features).toEqual({ senseHighlights: false, senseCoach: true, classCodes: false });
  });

  it("asks again after a bad moment", async () => {
    let asked = 0;
    const { store } = renderWithApp(<Shows name="classCodes" />, {
      respond: (config) => (config.url !== "/features" ? 200 : ++asked < 3 ? "offline" : { status: 200, data: { classCodes: true } }),
    });
    await store.dispatch(getFeatures([1, 1]));
    expect(asked).toBe(3);
    expect(store.getState().features.classCodes).toBe(true);
    expect(store.getState().session.featuresAnswered).toBe(true);
  });

  it("keeps everything off when the backend can't be asked", async () => {
    for (const respond of [() => "offline" as const, () => 404, () => 500]) {
      const { store, unmount } = renderWithApp(<Shows name="senseCoach" />, { respond });
      await store.dispatch(getFeatures([1]));
      expect(store.getState().features).toEqual(NO_FEATURES);
      unmount();
    }
  });

  // On a fresh load of the Gallery, index.html asks for the flags before the
  // app's code arrives (see vite.config.ts), so its cards don't move down
  // when the flags answer late
  describe("asked early by index.html", () => {
    const early = (status: number, data: unknown) =>
      Promise.resolve(new Response(JSON.stringify(data), { status }));
    afterEach(() => {
      delete window.earlyRequests;
    });

    it("uses that answer, without asking again", async () => {
      window.earlyRequests = { "/features": early(200, { senseHighlights: true, senseCoach: false }) };
      const { store } = renderWithApp(<Shows name="senseHighlights" />, { respond: () => "offline" });
      await store.dispatch(getFeatures());

      expect(store.getState().features).toEqual({ senseHighlights: true, senseCoach: false, classCodes: false });
      expect(store.getState().session.featuresAnswered).toBe(true);
      expect(window.earlyRequests?.["/features"]).toBeUndefined();
    });

    it("asks again the usual way after no answer (offline)", async () => {
      window.earlyRequests = { "/features": Promise.reject(new TypeError("Failed to fetch")) };
      const { store } = renderWithApp(<Shows name="senseCoach" />, {
        respond: (config) => (config.url === "/features" ? { status: 200, data: { senseCoach: true } } : 200),
      });
      await store.dispatch(getFeatures());

      expect(store.getState().features.senseCoach).toBe(true);
      expect(store.getState().session.featuresAnswered).toBe(true);
    });

    it("asks again after a server error too", async () => {
      window.earlyRequests = { "/features": early(500, {}) };
      const requests: string[] = [];
      const { store } = renderWithApp(<Shows name="senseCoach" />, {
        respond: (config) => {
          requests.push(`${config.method} ${config.url}`);
          return config.url === "/features" ? { status: 200, data: { senseCoach: true } } : 200;
        },
      });
      await store.dispatch(getFeatures([1]));

      expect(store.getState().features).toMatchObject({ senseCoach: true });
      expect(store.getState().session.featuresAnswered).toBe(true);
      expect(requests).toContain("get /features");
    });
  });

  it("only keeps flags it knows, and only a real true turns one on", () => {
    const sent = { senseCoach: "yes", senseHighlights: true, flyingCars: true } as never;
    expect(reducer(undefined, { type: "FETCH_FEATURES", payload: sent })).toEqual({
      senseHighlights: true,
      senseCoach: false,
      classCodes: false,
    });
    // The sign-up check's key rides in the same answer: the flags read as before
    const withKey = { senseHighlights: true, senseCoach: false, classCodes: true, signUpCheckKey: "1x00000000000000000000AA" };
    expect(reducer(undefined, { type: "FETCH_FEATURES", payload: withKey })).toEqual({
      senseHighlights: true,
      senseCoach: false,
      classCodes: true,
    });
    // An old backend's page for a missing address isn't flags at all
    expect(reducer(undefined, { type: "FETCH_FEATURES", payload: "<html>" as never })).toEqual(NO_FEATURES);
  });
});

describe("the sign-up check's site key", () => {
  const answered = (payload: unknown) => signUpCheckKey(undefined, { type: "FETCH_FEATURES", payload: payload as never });

  it("is none until the backend sends one", () => {
    expect(signUpCheckKey(undefined, { type: "FEATURES_ANSWERED" })).toBeNull();
    expect(answered({ classCodes: true })).toBeNull();
    expect(answered("<html>")).toBeNull();
  });

  it("is kept when it is a well-shaped key, and nothing else", () => {
    expect(answered({ classCodes: true, signUpCheckKey: "0x4AAAAAAAsiteKey_-0123" })).toBe("0x4AAAAAAAsiteKey_-0123");
    for (const bad of [true, 5, "", "javascript:alert(1)", "0x has spaces", { key: 1 }]) {
      expect(answered({ signUpCheckKey: bad })).toBeNull();
    }
  });

  it("goes when a later answer holds none", () => {
    const before = answered({ signUpCheckKey: "0x4AAAAAAAsiteKey_-0123" });
    expect(signUpCheckKey(before, { type: "FETCH_FEATURES", payload: { classCodes: true } as never })).toBeNull();
  });
});
