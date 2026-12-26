import { PassThrough, Readable } from "node:stream";
import type { KeptCopy, Store } from "../backup/store.js";

// A bucket in memory, for the backup's tests. `at`: when a kept file says it
// was made.
export const memoryStore = (at = () => new Date()) => {
  const pending = new Map<string, Buffer>();
  const files = new Map<string, Buffer>();
  const copies: KeptCopy[] = [];
  const store: Store = {
    kept: async () => copies.toSorted((a, b) => b.at.getTime() - a.at.getTime()),
    write: (name) => {
      const to = new PassThrough();
      const chunks: Buffer[] = [];
      to.on("data", (chunk) => chunks.push(chunk));
      to.on("end", () => pending.set(name, Buffer.concat(chunks)));
      return to;
    },
    readPending: (name) => Readable.from([pending.get(name) ?? Buffer.alloc(0)]),
    readKept: (name) => Readable.from([files.get(name) ?? Buffer.alloc(0)]),
    keep: async (name, counts) => {
      files.set(name, pending.get(name)!);
      copies.push({ name, at: at(), counts });
    },
  };
  return { store, pending, files, copies };
};
