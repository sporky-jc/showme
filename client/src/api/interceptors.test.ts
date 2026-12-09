import { describe, expect, it, vi } from "vitest";
import axios from "axios";
import { setupInterceptors } from "./interceptors";
import { fakeNetwork } from "../test/testUtils";
import type { Outcome, Respond } from "../test/testUtils";

// A fresh axios copy per test, wired to the pretend network, plus a fake
// store that just records which actions were sent.
const setup = (respond: Respond) => {
  const api = axios.create({ baseURL: "/api", adapter: fakeNetwork(respond) });
  const store = { dispatch: vi.fn() };
  setupInterceptors(store, api);
  return { api, store };
};

describe("the 401 rule", () => {
  it("logs out when any request comes back 401", async () => {
    const { api, store } = setup(() => 401);

    await expect(api.get("/MyPage")).rejects.toThrow();

    expect(store.dispatch).toHaveBeenCalledWith({ type: "LOGOUT" });
  });

  it("still passes the error on, so the page can stop its spinner", async () => {
    const { api } = setup(() => 401);

    await expect(api.get("/MyPage")).rejects.toMatchObject({
      response: { status: 401 },
    });
  });

  it("doesn't log out when the login request itself is rejected", async () => {
    const { api, store } = setup(() => 401);

    await expect(api.post("/auth", { token: "bad" })).rejects.toThrow();

    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it.each(["/auth/kid", "/auth/tap", "/auth/class", "/auth/number"])(
    "doesn't log out when a kid's sign-in request (%s) is rejected: wrong words mean \"try again\"",
    async (url) => {
      const { api, store } = setup(() => 401);

      await expect(api.post(url, {})).rejects.toThrow();

      expect(store.dispatch).not.toHaveBeenCalled();
    }
  );

  it.each<[string, Outcome]>([
    ["a server error (500)", 500],
    ["forbidden (403)", 403],
    ["no answer at all (offline)", "offline"],
  ])("doesn't log out on %s", async (_, outcome) => {
    const { api, store } = setup(() => outcome);

    await expect(api.get("/MyPage")).rejects.toThrow();

    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("lets successful responses through untouched", async () => {
    const { api, store } = setup(() => ({ status: 200, data: { ok: true } }));

    const res = await api.get("/MyPage");

    expect(res.data).toEqual({ ok: true });
    expect(store.dispatch).not.toHaveBeenCalled();
  });
});

// A session that runs out never costs a kid their sentence: a kid's save
// (it says who it is from) that comes back 401 is sent again once a new
// session is started, where the device knows the kid.
describe("a kid's save that comes back 401", () => {
  const KID = "kid-1";
  const save = (api: ReturnType<typeof setup>["api"], show = "Mine.") =>
    api.post("/MyPage", { from: KID, title: "day1", show });
  // A pretend server whose session has run out until the kid's name is tapped
  const server = (kids: { id: string; name: string; private: boolean }[], tapOutcome: Outcome = 200) => {
    let signedIn = false;
    const seen: string[] = [];
    const respond: Respond = (config) => {
      seen.push(`${config.method} ${config.url}`);
      if (config.url === "/auth/device") return { status: 200, data: { kids } };
      if (config.url === "/auth/tap") {
        if (tapOutcome === 200) signedIn = true;
        return tapOutcome;
      }
      if (config.url === "/MyPage") return signedIn ? { status: 201, data: { saved: JSON.parse(config.data).show } } : 401;
      return 200;
    };
    return { respond, seen };
  };
  const known = [{ id: KID, name: "Brave Otter", private: false }];

  it("starts a new session with nothing asked on a device that knows the kid, and sends the save again", async () => {
    const { respond, seen } = server(known);
    const { api, store } = setup(respond);

    const res = await save(api);

    expect(res.data).toEqual({ saved: "Mine." });
    expect(seen).toEqual(["post /MyPage", "get /auth/device", "post /auth/tap", "post /MyPage"]);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("shares one new session between saves refused at the same moment", async () => {
    const { respond, seen } = server(known);
    const { api } = setup(respond);

    const answers = await Promise.all([save(api, "One."), save(api, "Two."), save(api, "Three.")]);

    expect(answers.map((res) => res.data.saved).sort()).toEqual(["One.", "Three.", "Two."]);
    expect(seen.filter((line) => line === "post /auth/tap")).toHaveLength(1);
    expect(seen.filter((line) => line === "get /auth/device")).toHaveLength(1);
  });

  it("does the same when another kid signed in here since (403, wrongWriter)", async () => {
    let tapped = false;
    const { api } = setup((config) => {
      if (config.url === "/auth/device") return { status: 200, data: { kids: known } };
      if (config.url === "/auth/tap") {
        tapped = true;
        return 200;
      }
      return tapped ? 201 : { status: 403, data: { message: "Someone else is signed in here now.", wrongWriter: true } };
    });

    await expect(save(api)).resolves.toMatchObject({ status: 201 });
  });

  it("asks for the secret words of a kid whose notebook is kept private, with no tap sent", async () => {
    const { respond, seen } = server([{ ...known[0], private: true }]);
    const { api, store } = setup(respond);

    await expect(save(api)).rejects.toMatchObject({ kidSave: { kind: "words", known: true } });
    expect(seen).not.toContain("post /auth/tap");
    // Not signed out of the page: their words stay in the box
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("asks for the secret words on a device that doesn't know the kid", async () => {
    const { respond, seen } = server([{ id: "kid-2", name: "Calm Heron", private: false }]);
    const { api, store } = setup(respond);

    await expect(save(api)).rejects.toMatchObject({ kidSave: { kind: "words", known: false } });
    expect(seen).not.toContain("post /auth/tap");
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("asks for the secret words when the tap is refused or can't be sent", async () => {
    for (const outcome of [401, "offline"] as Outcome[]) {
      const { api } = setup(server(known, outcome).respond);
      await expect(save(api)).rejects.toMatchObject({ kidSave: { kind: "words", known: true } });
    }
  });

  it("tells a kid whose family is paused to ask their grown-up, and never asks for their words", async () => {
    const paused = { status: 403, data: { message: "Writing is paused for now. Ask your grown-up.", paused: true } } as Outcome;
    // The device says the kid is paused: no tap is tried
    const listed = server([{ ...known[0], paused: true } as (typeof known)[number]]);
    await expect(save(setup(listed.respond).api)).rejects.toMatchObject({ kidSave: { kind: "ended" } });
    expect(listed.seen).not.toContain("post /auth/tap");
    // Paused just after the names came: the tap says so
    await expect(save(setup(server(known, paused).respond).api)).rejects.toMatchObject({ kidSave: { kind: "ended" } });
    // Paused while still signed in: the save itself says so, and nothing else is tried
    const seen: string[] = [];
    const { api, store } = setup((config) => {
      seen.push(`${config.method} ${config.url}`);
      return paused;
    });
    await expect(save(api)).rejects.toMatchObject({ kidSave: { kind: "ended" } });
    expect(seen).toEqual(["post /MyPage"]);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("says so when the login was ended on purpose, and tries nothing", async () => {
    const seen: string[] = [];
    const { api, store } = setup((config) => {
      seen.push(`${config.method} ${config.url}`);
      return { status: 401, data: { message: "Unauthorized", ended: true } };
    });

    await expect(save(api)).rejects.toMatchObject({ kidSave: { kind: "ended" } });
    expect(seen).toEqual(["post /MyPage"]);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("starts only one new session for a save: refused again, it asks for the words", async () => {
    const seen: string[] = [];
    const { api } = setup((config) => {
      seen.push(`${config.method} ${config.url}`);
      if (config.url === "/auth/device") return { status: 200, data: { kids: known } };
      if (config.url === "/auth/tap") return 200;
      return 401;
    });

    await expect(save(api)).rejects.toMatchObject({ kidSave: { kind: "words", known: true } });
    expect(seen.filter((line) => line === "post /MyPage")).toHaveLength(2);
    expect(seen.filter((line) => line === "post /auth/tap")).toHaveLength(1);
  });

  it("leaves a save that doesn't say who it is from to the 401 rule", async () => {
    const { api, store } = setup(() => 401);

    await expect(api.post("/MyPage", { title: "day1", show: "Mine." })).rejects.toThrow();

    expect(store.dispatch).toHaveBeenCalledWith({ type: "LOGOUT" });
  });

  it("leaves a kid's other refusals alone", async () => {
    const { api, store } = setup(() => ({ status: 429, data: { message: "That's a lot of saving for one day!" } }));

    const error = await save(api).catch((refused) => refused);

    expect(error.response.status).toBe(429);
    expect(error.kidSave).toBeUndefined();
    expect(store.dispatch).not.toHaveBeenCalled();
  });
});
