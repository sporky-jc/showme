import type { Readable, Writable } from "node:stream";

// Where copies are kept: a private Google Cloud Storage bucket. A copy is
// written to pending/, and only one that was read back and checked goes to
// backups/. The bucket itself deletes old files; the server can't.

export type KeptCopy = { name: string; at: Date; counts: Record<string, number> };

export interface Store {
  // The good copies, newest first
  kept(): Promise<KeptCopy[]>;
  write(name: string): Writable;
  readPending(name: string): Readable;
  readKept(name: string): Readable;
  keep(name: string, counts: Record<string, number>): Promise<void>;
}

const countsIn = (said: unknown): Record<string, number> => {
  try {
    return JSON.parse(String(said)) ?? {};
  } catch {
    return {};
  }
};

export const bucketStore = async (bucketName: string, options: { apiEndpoint?: string; projectId?: string } = {}): Promise<Store> => {
  // Loaded only here: without the library there are no backups, but the site
  // still starts
  const { Storage } = await import("@google-cloud/storage");
  const bucket = new Storage(options).bucket(bucketName);
  // Never write over a file that's there
  const preconditionOpts = { ifGenerationMatch: 0 };
  return {
    async kept() {
      const [files] = await bucket.getFiles({ prefix: "backups/" });
      return files
        .map((file) => ({
          name: file.name.slice("backups/".length),
          at: new Date(String(file.metadata.timeCreated)),
          counts: countsIn(file.metadata.metadata?.counts),
        }))
        .sort((a, b) => b.at.getTime() - a.at.getTime());
    },
    // (In one request: stopped halfway, it leaves no file)
    write: (name) => bucket.file(`pending/${name}`).createWriteStream({ resumable: false, contentType: "application/gzip", preconditionOpts }),
    readPending: (name) => bucket.file(`pending/${name}`).createReadStream(),
    readKept: (name) => bucket.file(`backups/${name}`).createReadStream(),
    async keep(name, counts) {
      await bucket.file(`pending/${name}`).copy(bucket.file(`backups/${name}`), {
        contentType: "application/gzip",
        metadata: { counts: JSON.stringify(counts) },
        preconditionOpts,
      });
    },
  };
};
