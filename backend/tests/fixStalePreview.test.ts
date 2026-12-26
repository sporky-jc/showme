import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// .github/scripts/fix-stale-preview.mjs, against a stand-in for the preview,
// GitHub and Netlify
const script = fileURLToPath(new URL("../../.github/scripts/fix-stale-preview.mjs", import.meta.url));
const NEW = "b".repeat(40);
const OLD = "a".repeat(40);
const NO_REF = "Failed during stage 'preparing repo': git ref pull/7/head does not exist";

type Deploy = { id: string; state: string; error_message?: string; review_id?: number; commit_ref?: string | null };
type World = {
  preview: string; // the commit the preview serves; "" for none yet
  pointers: string[]; // what GitHub's pointer says, one per look; the last stays
  deploys: Deploy[]; // newest last
  rebuildFixes?: boolean;
  netlifyStatus?: number;
  head?: string; // the pull request's newest commit; NEW if left out
};
let server: Server | undefined;
afterEach(() => server?.close());

const run = async (world: World) => {
  const rebuilt: { id: string; auth?: string }[] = [];
  server = createServer((request, response) => {
    const url = request.url ?? "";
    const json = (body: unknown, status = 200) => response.writeHead(status).end(JSON.stringify(body));
    if (url.startsWith("/version.txt")) return response.writeHead(world.preview ? 200 : 404).end(world.preview);
    if (url.includes("/git/ref/pull/7/head")) {
      const sha = world.pointers.length > 1 ? world.pointers.shift() : world.pointers[0];
      return sha ? json({ object: { sha } }) : json({}, 404);
    }
    if (url.endsWith("/pulls/7")) return json({ state: "open", head: { sha: world.head ?? NEW } });
    if (world.netlifyStatus) return json({}, world.netlifyStatus);
    if (request.method === "POST") {
      rebuilt.push({ id: url.split("/")[2], auth: request.headers.authorization });
      world.deploys.push({ id: `again${rebuilt.length}`, state: "ready", commit_ref: null });
      if (world.rebuildFixes !== false) world.preview = NEW;
      return json({}, 201);
    }
    return json(
      world.deploys.map((deploy, i) => ({
        context: "deploy-preview",
        review_id: 7,
        commit_ref: NEW,
        created_at: `2026-12-22T07:00:0${i}.000Z`,
        ...deploy,
      }))
    );
  });
  await new Promise<void>((ready) => server!.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const child = spawn(process.execPath, [script], {
    env: {
      PATH: process.env.PATH,
      HEAD_SHA: NEW,
      NETLIFY_TOKEN: "test",
      PREVIEW_URL: base,
      NETLIFY_API_URL: base,
      GITHUB_API_URL: base,
      WAIT_MS: "1",
    },
  });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const code = await new Promise((done) => child.on("close", done));
  return { code, output, rebuilt };
};

describe("fix a stale preview", () => {
  it("leaves a preview with the right commit alone", async () => {
    const { code, rebuilt } = await run({ preview: NEW, pointers: [NEW], deploys: [{ id: "d1", state: "ready" }] });
    expect({ code, rebuilt }).toEqual({ code: 0, rebuilt: [] });
  });

  it("builds again when the first build found no pointer, once GitHub has one", async () => {
    const { code, rebuilt } = await run({
      preview: "",
      pointers: ["", "", NEW],
      deploys: [{ id: "d1", state: "error", error_message: NO_REF }],
    });
    expect({ code, rebuilt }).toEqual({ code: 0, rebuilt: [{ id: "d1", auth: "Bearer test" }] });
  });

  it("builds again when a ready build holds the commit before", async () => {
    const { code, rebuilt } = await run({ preview: OLD, pointers: [OLD, NEW], deploys: [{ id: "d1", state: "ready" }] });
    expect({ code, ids: rebuilt.map((r) => r.id) }).toEqual({ code: 0, ids: ["d1"] });
  });

  it("never builds again while the pointer is behind", async () => {
    const { code, rebuilt } = await run({ preview: OLD, pointers: [OLD], deploys: [{ id: "d1", state: "ready" }] });
    expect({ code, rebuilt }).toEqual({ code: 1, rebuilt: [] });
  });

  it("doesn't build broken code again, and says why it failed", async () => {
    const { code, output, rebuilt } = await run({
      preview: OLD,
      pointers: [NEW],
      deploys: [{ id: "d1", state: "error", error_message: "Build script returned non-zero exit code: 2" }],
    });
    expect({ code, rebuilt }).toEqual({ code: 0, rebuilt: [] });
    expect(output).toContain("non-zero exit code");
  });

  it("waits for a build that is still going, and ignores other pull requests", async () => {
    const { code, rebuilt } = await run({
      preview: OLD,
      pointers: [NEW],
      deploys: [
        { id: "d1", state: "building" },
        { id: "other", state: "error", error_message: NO_REF, review_id: 8 },
      ],
    });
    expect({ code, rebuilt }).toEqual({ code: 1, rebuilt: [] });
  });

  it("judges only this commit's builds, not an older push's", async () => {
    const { code, rebuilt } = await run({
      preview: OLD,
      pointers: [NEW],
      deploys: [
        { id: "d2", state: "ready" },
        { id: "old", state: "error", error_message: "Build script failed", commit_ref: OLD },
      ],
    });
    expect({ code, ids: rebuilt.map((r) => r.id) }).toEqual({ code: 0, ids: ["d2"] });
  });

  it("ends quietly when a newer push took over", async () => {
    const { code, rebuilt } = await run({
      preview: OLD,
      pointers: ["c".repeat(40)],
      head: "c".repeat(40),
      deploys: [{ id: "d1", state: "ready" }],
    });
    expect({ code, rebuilt }).toEqual({ code: 0, rebuilt: [] });
  });

  it("counts the builds an earlier job asked for", async () => {
    const deploys = ["d1", "d2", "d3", "d4"].map((id) => ({ id, state: "ready" }));
    const { code, rebuilt } = await run({ preview: OLD, pointers: [NEW], deploys });
    expect({ code, rebuilt }).toEqual({ code: 1, rebuilt: [] });
  });

  it("stops after 3 rebuilds", async () => {
    const { code, rebuilt } = await run({
      preview: OLD,
      pointers: [NEW],
      deploys: [{ id: "d1", state: "ready" }],
      rebuildFixes: false,
    });
    expect({ code, count: rebuilt.length }).toEqual({ code: 1, count: 3 });
  });

  it("says so when Netlify refuses the token, and never prints it", async () => {
    const { code, output } = await run({ preview: OLD, pointers: [NEW], deploys: [], netlifyStatus: 401 });
    expect(code).toBe(1);
    expect(output).toContain("refused the token");
    expect(output).not.toContain("Bearer");
  });
});
