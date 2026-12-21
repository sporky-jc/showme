import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { createUser, sessionCookie } from "./helpers.js";

// Every answer from the API tells browsers not to keep a copy, so a kid's
// sentences or name can't be read back out of a shared computer's cache.
// (tasks/claude-no-store-plan.md)

const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken(...args: unknown[]) {
      return verifyIdToken(...args);
    }
  },
}));

const noStore = (res: { headers: Record<string, string | string[] | undefined> }) =>
  expect(res.headers["cache-control"]).toBe("no-store");

describe("Cache-Control: no-store", () => {
  it("is on a signed-in answer", async () => {
    const cookie = sessionCookie(await createUser());
    const res = await request(app).get("/MyPage").set("Cookie", cookie);
    expect(res.status).toBe(200);
    noStore(res);
  });

  it("is on a signed-out answer, public or refused", async () => {
    const features = await request(app).get("/features");
    expect(features.status).toBe(200);
    noStore(features);
    const refused = await request(app).get("/MyPage");
    expect(refused.status).toBe(401);
    noStore(refused);
  });

  it("is on the sign-in answer, which still sets the login cookie", async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ sub: "google-no-store", given_name: "ada", family_name: "lovelace", email: "ada@example.com" }),
    });
    const res = await request(app).post("/auth").send({ token: "t" });
    expect(res.status).toBe(200);
    expect(res.headers["set-cookie"]).toBeDefined();
    noStore(res);
  });

  it("is on the answers sent before any route: too large, broken JSON, no such address", async () => {
    const big = await request(app).post("/auth").set("Content-Length", String(2 * 1024 * 1024)).send("x");
    expect(big.status).toBe(413);
    noStore(big);
    const broken = await request(app).post("/auth").set("Content-Type", "application/json").send("{not json");
    expect(broken.status).toBe(400);
    noStore(broken);
    const missing = await request(app).get("/no-such-address");
    expect(missing.status).toBe(404);
    noStore(missing);
  });

  // The backend's own public folder is served before the step (the order of steps)
  it("isn't on the backend's own public files", async () => {
    const res = await request(app).get("/tellList.ts");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).not.toBe("no-store");
  });
});
