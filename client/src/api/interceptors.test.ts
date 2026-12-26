import { describe, expect, it, vi } from "vitest";
import axios from "axios";
import { API, logoutUser } from "./index";
import { kidSaveProblemOf, setupInterceptors, signInNeeded } from "./interceptors";
import { fakeNetwork } from "../test/testUtils";
import type { Outcome, Respond } from "../test/testUtils";

// A fresh axios copy per test, wired to the pretend network, plus a fake
// store that just records which actions were sent. `screen`: who is on it.
const setup = (respond: Respond) => {
  const api = axios.create({ baseURL: "/api", adapter: fakeNetwork(respond) });
  const screen: { id?: string } = { id: "kid-1" };
  const store = { dispatch: vi.fn(), getState: () => ({ user: screen }) };
  setupInterceptors(store, api);
  return { api, store, screen };
};

// A save that isn't a kid's (api/index.ts marks it as it is sent), refused
// because someone else has signed in since: the Write page asks the student
// to sign in again. Never the kids' way back in, whatever the id looks like.
describe("a Google student's save when someone else is signed in", () => {
  const save = { from: "kid-1", title: "day1", show: "Frost bit my nose." };
  const marked = { notKid: true } as object;

  it.each(["wrongWriter", "otherWriter"])("says to sign in (%s), asks nothing else and signs nobody out", async (why) => {
    const asked: (string | undefined)[] = [];
    const { api, store } = setup((config) => {
      asked.push(config.url);
      return { status: 403, data: { message: "no", [why]: true } };
    });

    const refused = await api.post("/MyPage", save, marked).catch((error: unknown) => error);

    expect(signInNeeded(refused)).toBe("other");
    expect(kidSaveProblemOf(refused)).toBeUndefined();
    expect(asked).toEqual(["/MyPage"]);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("says nothing of the sort for another refusal", async () => {
    const { api } = setup(() => ({ status: 403, data: { message: "Grown-ups can't save a sentence." } }));
    const refused = await api.patch("/MyPage", save, marked).catch((error: unknown) => error);
    expect(signInNeeded(refused)).toBeUndefined();
  });

  // The hour is up, or they were logged out on another device: their words
  // are on the page, so they aren't signed out of it
  it.each([
    ["a save", "post", { message: "Unauthorized" }],
    ["a save, logged out on another device", "patch", { message: "Unauthorized", ended: true }],
    ["the list asked for after a save", "get", { message: "Unauthorized" }],
  ])("says to sign in when nobody is signed in now (%s)", async (_, method, data) => {
    const { api, store } = setup(() => ({ status: 401, data }));
    const refused = await api
      .request({ url: "/MyPage", method, data: method === "get" ? undefined : save, ...marked })
      .catch((error: unknown) => error);
    expect(signInNeeded(refused)).toBe("hour");
    expect(kidSaveProblemOf(refused)).toBeUndefined();
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it("isn't told to a kid's page", async () => {
    const { api } = setup(() => ({ status: 403, data: { message: "no", otherWriter: true } }));
    const refused = await api.post("/MyPage", save).catch((error: unknown) => error);
    expect(signInNeeded(refused)).toBeUndefined();
    expect(kidSaveProblemOf(refused)).toBeUndefined();
  });
});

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

  // Mia's save is refused only after she left: starting a session for her now
  // would sign her back in, under the next kid
  it.each([
    ["the next kid is on the screen", "kid-2"],
    ["nobody is signed in", undefined],
  ])("never signs a kid who left back in: %s", async (_, next) => {
    const { respond, seen } = server(known);
    const { api, store, screen } = setup(respond);

    const saving = save(api);
    screen.id = next;

    await expect(saving).rejects.toMatchObject({ kidSave: { kind: "words", known: true } });
    expect(seen).not.toContain("post /auth/tap");
    expect(seen.filter((line) => line === "post /MyPage")).toHaveLength(1);
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it.each<[string, Outcome]>([
    ["", 200],
    [", even if the server can't be told", "offline"],
  ])("ends the new session again when the kid leaves while it starts%s", async (_, logout) => {
    const { respond, seen } = server(known);
    const { api, screen } = setup((config) => {
      const outcome = respond(config);
      if (config.url === "/auth/tap") screen.id = "kid-2";
      return config.url === "/Logout" ? logout : outcome;
    });

    await expect(save(api)).rejects.toMatchObject({ kidSave: { kind: "words", known: true } });
    expect(seen).toEqual(["post /MyPage", "get /auth/device", "post /auth/tap", "post /Logout"]);
  });

  // Their old cookie ran out, so the log-out they pressed brought none and
  // cleared nothing: the tap's new one must go too
  it("ends the new session again when the tap comes back while the kid is logging out", async () => {
    let loggedOut: (outcome: Outcome) => void = () => {};
    const adapter = API.defaults.adapter;
    API.defaults.adapter = fakeNetwork(() => new Promise((resolve) => (loggedOut = resolve)));
    let leaving: Promise<unknown> = Promise.resolve();
    const { respond, seen } = server(known);
    const { api } = setup((config) => {
      const outcome = respond(config);
      if (config.url === "/auth/tap") leaving = logoutUser();
      return outcome;
    });

    await expect(save(api)).rejects.toMatchObject({ kidSave: { kind: "words", known: true } });
    expect(seen).toEqual(["post /MyPage", "get /auth/device", "post /auth/tap", "post /Logout"]);

    // The log-out didn't work: they're still here, and can save again
    loggedOut("offline");
    await expect(leaving).rejects.toThrow();
    API.defaults.adapter = adapter;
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
