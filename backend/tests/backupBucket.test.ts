import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { PassThrough } from "node:stream";
import { pipeline } from "node:stream/promises";
import { CRC32C } from "@google-cloud/storage";
import mongoose from "mongoose";
import { afterAll, beforeAll, expect, it } from "vitest";
import { restoreCopy } from "../backup/restore.js";
import { saveCopy } from "../backup/save.js";
import { bucketStore, type Store } from "../backup/store.js";
import { createSentence, createUser } from "./helpers.js";

// The real Google library, against a small stand-in for Cloud Storage that
// answers only the four requests the backup may make. Anything else (a
// delete, an overwrite) is refused and noted.
type Stored = { data: Buffer; timeCreated: string; metadata?: Record<string, string> };
const files = new Map<string, Stored>();
const refused: string[] = [];
let server: Server;
let store: Store;

const hashOf = (data: Buffer) => {
  const crc = new CRC32C();
  crc.update(data);
  return crc.toString();
};
const answerOf = (name: string) => ({ kind: "storage#object", name, bucket: "b", generation: "1", crc32c: hashOf(files.get(name)!.data), size: String(files.get(name)!.data.length), timeCreated: files.get(name)!.timeCreated, metadata: files.get(name)!.metadata });

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    try {
      for await (const chunk of req) chunks.push(chunk);
    } catch {
      return; // an upload stopped halfway
    }
    const body = Buffer.concat(chunks);
    const url = new URL(req.url!, "http://x");
    const say = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    const put = (name: string, data: Buffer, metadata?: Record<string, string>) => {
      if (url.searchParams.get("ifGenerationMatch") !== "0" || files.has(name)) {
        refused.push(`overwrite ${name}`);
        return say(412, { error: { code: 412, message: "exists" } });
      }
      files.set(name, { data, timeCreated: new Date().toISOString(), metadata });
      return true;
    };
    const copied = /\/o\/([^/]+)\/rewriteTo\/b\/b\/o\/([^/]+)$/.exec(url.pathname);
    const one = /\/b\/b\/o\/([^/]+)$/.exec(url.pathname);
    if (req.method === "POST" && url.pathname.includes("/upload/")) {
      // multipart: a JSON part, then the file
      const mark = `--${/boundary="?([^";]+)/.exec(req.headers["content-type"]!)![1]}`;
      const first = body.indexOf("\r\n\r\n") + 4;
      const second = body.indexOf("\r\n\r\n", first) + 4;
      const name = url.searchParams.get("name") ?? JSON.parse(body.subarray(first, body.indexOf(mark, first)).toString()).name;
      if (put(name, body.subarray(second, body.lastIndexOf(`\r\n${mark}--`))) === true) say(200, answerOf(name));
    } else if (req.method === "POST" && copied) {
      const [from, to] = [copied[1], copied[2]].map(decodeURIComponent);
      if (!files.has(from)) return say(404, { error: { code: 404, message: "no such file" } });
      if (put(to, files.get(from)!.data, JSON.parse(body.toString()).metadata) === true) say(200, { done: true, resource: answerOf(to) });
    } else if (req.method === "GET" && one && files.has(decodeURIComponent(one[1]))) {
      const { data } = files.get(decodeURIComponent(one[1]))!;
      res.writeHead(200, { "content-type": "application/gzip", "x-goog-hash": `crc32c=${hashOf(data)}` }).end(data);
    } else if (req.method === "GET" && url.pathname.endsWith("/b/b/o")) {
      say(200, { items: [...files.keys()].filter((name) => name.startsWith(url.searchParams.get("prefix") ?? "")).map(answerOf) });
    } else {
      refused.push(`${req.method} ${url.pathname}`);
      say(403, { error: { code: 403, message: "refused" } });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  store = await bucketStore("b", { apiEndpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, projectId: "p" });
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

it("saves, lists and puts back a copy, asking only for what the server may do", async () => {
  await createSentence(await createUser());
  const client = mongoose.connection.getClient();
  const { name } = await saveCopy(client, mongoose.connection.db!, store);
  expect([...files.keys()]).toEqual([`pending/${name}`, `backups/${name}`]);
  const [newest] = await store.kept();
  expect(newest).toMatchObject({ name, counts: { profiles: 1, sentences: 1 } });
  expect(Date.now() - newest.at.getTime()).toBeLessThan(60_000);

  const target = client.db("from-the-bucket");
  await restoreCopy(target, () => store.readKept(name));
  expect(await target.collection("sentences").countDocuments()).toBe(1);
  await target.dropDatabase();
  expect(refused).toEqual([]);
});

it("a folder made in Google's console is no copy, and a file that's already kept is no fault", async () => {
  const before = (await store.kept()).length;
  files.set("backups/notes.jsonl.gz", { data: Buffer.from("a"), timeCreated: new Date().toISOString() });
  files.set("backups/", { data: Buffer.alloc(0), timeCreated: new Date().toISOString() });
  expect(await store.kept()).toHaveLength(before);
  // Put back by hand: as old as its name says
  files.set("backups/2026-12-01T10-00-05Z.jsonl.gz", { data: Buffer.from("a"), timeCreated: new Date().toISOString() });
  expect((await store.kept()).at(-1)!.at).toEqual(new Date("2026-12-01T10:00:05Z"));
  files.set("pending/twice.jsonl.gz", { data: Buffer.from("a"), timeCreated: new Date().toISOString() });
  await store.keep("twice.jsonl.gz", {});
  await expect(store.keep("twice.jsonl.gz", {})).resolves.toBeUndefined();
  await expect(store.keep("missing.jsonl.gz", {})).rejects.toThrow();
});

it("an upload stopped halfway leaves no file", async () => {
  const stop = new AbortController();
  const from = new PassThrough();
  from.write("half");
  setTimeout(() => stop.abort(), 100);
  await expect(pipeline(from, store.write("half"), { signal: stop.signal })).rejects.toThrow();
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(files.has("pending/half")).toBe(false);
});
