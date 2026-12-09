import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../app.js";
import Profile from "../models/profile.js";
import { LOGOUTS_PER_MINUTE, SIGNED_IN_REQUESTS_PER_MINUTE } from "../middlewares/rateLimit.js";
import { createAdmin, createUser, sessionCookie } from "./helpers.js";

// The per-minute limit on the routes that look up who is signed in and had
// none: GET /MyPage, GET /Login, GET /Admin and PATCH /Admin share one count
// per user; POST /Logout has its own.

// One listening server for the whole file. These tests send a few thousand
// requests; handing supertest the app would open a new port for each one,
// and the other test files' throwaway databases pick their ports at the same
// time (a port taken in between stops that file from starting).
let server: Server;
beforeAll(() => {
  server = app.listen(0);
});
afterAll(() => {
  server.close();
});

const get = (path: string, cookie?: string) => {
  const asked = request(server).get(path);
  return cookie ? asked.set("Cookie", cookie) : asked;
};
const logOut = (cookie?: string) => {
  const asked = request(server).post("/Logout");
  return cookie ? asked.set("Cookie", cookie) : asked;
};
// The statuses of this many requests, one after another
const statuses = async (times: number, ask: () => PromiseLike<{ status: number }>) => {
  const got: number[] = [];
  for (let i = 0; i < times; i++) got.push((await ask()).status);
  return got;
};
const all = (times: number, status: number) => Array(times).fill(status);

describe("the signed-in limit", () => {
  it("counts one user's requests over the four routes together, then answers 429", async () => {
    const admin = await createAdmin();
    const cookie = sessionCookie(admin);
    const paths = ["/Login", "/MyPage", "/Admin"];

    const within = await statuses(SIGNED_IN_REQUESTS_PER_MINUTE - 1, () => get(paths[0], cookie));
    expect(within).toEqual(all(SIGNED_IN_REQUESTS_PER_MINUTE - 1, 200));
    expect((await get("/MyPage", cookie)).status).toBe(200);

    for (const path of paths) expect((await get(path, cookie)).status).toBe(429);
    const decision = await request(server).patch("/Admin").set("Cookie", cookie).send({});
    expect(decision.status).toBe(429);
    // Plain words, and nothing about who asked
    expect(decision.body).toEqual({ message: "Too many requests. Wait a minute, then try again." });
    expect(JSON.stringify(decision.headers)).not.toContain(admin.id);
  });

  it("doesn't slow another user", async () => {
    const busy = sessionCookie(await createUser({ id: "111", email: "busy@example.com" }));
    const other = sessionCookie(await createUser({ id: "222", email: "other@example.com" }));
    await statuses(SIGNED_IN_REQUESTS_PER_MINUTE, () => get("/Login", busy));
    expect((await get("/Login", busy)).status).toBe(429);

    expect((await get("/Login", other)).status).toBe(200);
    expect((await get("/MyPage", other)).status).toBe(200);
  });

  it("never counts a visitor who isn't signed in: always 401, however many ask", async () => {
    const asked = await statuses(SIGNED_IN_REQUESTS_PER_MINUTE + 100, () => get("/Login"));
    expect(asked).toEqual(all(SIGNED_IN_REQUESTS_PER_MINUTE + 100, 401));
    expect((await get("/MyPage")).status).toBe(401);
    expect((await get("/Admin")).status).toBe(401);
  });

  it("takes a canceled login's requests off the count, and still says it was ended", async () => {
    const user = await createUser();
    const old = sessionCookie(user);
    await Profile.updateOne({ id: user.id }, { $inc: { tokenVersion: 1 } });

    const refused = await statuses(SIGNED_IN_REQUESTS_PER_MINUTE + 5, () => get("/Login", old));
    expect(refused).toEqual(all(SIGNED_IN_REQUESTS_PER_MINUTE + 5, 401));
    expect((await get("/MyPage", old)).body).toEqual({ message: "Unauthorized", ended: true });

    // The user's new login has its whole count
    const now = sessionCookie({ id: user.id, tokenVersion: 1 });
    expect((await get("/Login", now)).status).toBe(200);
  });

  it("lets a teacher decide 120 times in a minute", async () => {
    const cookie = sessionCookie(await createAdmin());
    const decided = await statuses(120, () => request(server).patch("/Admin").set("Cookie", cookie).send({}));
    // (An empty decision is refused as one, 400: it got past the limit)
    expect(decided).toEqual(all(120, 400));
    expect((await get("/Admin", cookie)).status).toBe(200);
  });

  it("skips the staging test accounts, which every browser test run shares", async () => {
    const cookie = sessionCookie(await createUser({ id: "test-student", email: "test-student@showme.test" }));
    const asked = await statuses(SIGNED_IN_REQUESTS_PER_MINUTE + 5, () => get("/Login", cookie));
    expect(asked).toEqual(all(SIGNED_IN_REQUESTS_PER_MINUTE + 5, 200));
  });
});

describe("the log-out limit", () => {
  it("still logs out after other requests: the login is canceled and the cookie cleared", async () => {
    const user = await createUser();
    const cookie = sessionCookie(user);
    await statuses(10, () => get("/Login", cookie));

    const res = await logOut(cookie);

    expect(res.status).toBe(200);
    expect(String(res.headers["set-cookie"])).toMatch(/session=;/);
    expect((await get("/Login", cookie)).status).toBe(401);
  });

  it("counts one user's log-outs apart from the pages' count", async () => {
    const user = await createUser();
    const cookie = sessionCookie(user);

    // The first cancels the login; the rest carry the canceled copy
    const asked = await statuses(LOGOUTS_PER_MINUTE + 10, () => logOut(cookie));
    expect(asked).toEqual([...all(LOGOUTS_PER_MINUTE, 200), ...all(10, 429)]);
    // Even past the limit, the browser is told to delete its cookie
    const past = await logOut(cookie);
    expect(past.status).toBe(429);
    expect(String(past.headers["set-cookie"])).toMatch(/session=;/);

    // The pages' count is untouched: the user's new login gets in
    const now = sessionCookie({ id: user.id, tokenVersion: 1 });
    const pages = await statuses(SIGNED_IN_REQUESTS_PER_MINUTE, () => get("/Login", now));
    expect(pages).toEqual(all(SIGNED_IN_REQUESTS_PER_MINUTE, 200));
  });

  it("doesn't let an old, canceled login's log-outs stop today's login from being canceled", async () => {
    const user = await createUser();
    const old = sessionCookie(user);
    await Profile.updateOne({ id: user.id }, { $inc: { tokenVersion: 1 } });
    const now = sessionCookie({ id: user.id, tokenVersion: 1 });
    await statuses(LOGOUTS_PER_MINUTE + 10, () => logOut(old));

    expect((await logOut(now)).status).toBe(200);
    expect((await Profile.findOne({ id: user.id }))?.tokenVersion).toBe(2);
    expect((await get("/Login", now)).status).toBe(401);
  });

  it("never counts a log-out with no login", async () => {
    const asked = await statuses(LOGOUTS_PER_MINUTE + 10, () => logOut());
    expect(asked).toEqual(all(LOGOUTS_PER_MINUTE + 10, 200));
  });

  it("skips the staging test accounts", async () => {
    const cookie = sessionCookie(await createUser({ id: "test-student", email: "test-student@showme.test" }));
    const asked = await statuses(LOGOUTS_PER_MINUTE + 5, () => logOut(cookie));
    expect(asked).toEqual(all(LOGOUTS_PER_MINUTE + 5, 200));
  });

  it("doesn't let one user's log-outs block another's", async () => {
    const busy = sessionCookie(await createUser({ id: "111", email: "busy@example.com" }));
    const other = sessionCookie(await createUser({ id: "222", email: "other@example.com" }));
    await statuses(LOGOUTS_PER_MINUTE + 1, () => logOut(busy));

    expect((await logOut(other)).status).toBe(200);
  });
});
