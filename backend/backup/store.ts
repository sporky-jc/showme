import type { Readable, Writable } from "node:stream";

// Where copies are kept: a private Google Cloud Storage bucket. A copy is
// written to pending/, and only one that was read back and checked goes to
// backups/. The bucket itself deletes old files; the server can't.

const COPY_ENDING = ".jsonl.gz";
// A copy is named after when it was made: 2026-12-26T10-00-05Z.jsonl.gz
export const copyName = (at: Date) => `${at.toISOString().slice(0, 19).replaceAll(":", "-")}Z${COPY_ENDING}`;
// (An invalid date for any other file)
const madeAt = (name: string) => {
  const [, day, h, m, s] = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)Z\.jsonl\.gz$/.exec(name) ?? [];
  return new Date(day ? `${day}T${h}:${m}:${s}Z` : NaN);
};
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
        .map((file) => ({ file, name: file.name.slice("backups/".length) }))
        // (A folder made in Google's console is a file too: an empty one)
        .filter(({ name }) => !Number.isNaN(madeAt(name).getTime()))
        .map(({ file, name }) => ({
          name,
          // (By its name: a copy put back in the folder by hand is as old as
          // it was)
          at: madeAt(name),
          counts: countsIn(file.metadata.metadata?.counts),
        }))
        .sort((a, b) => b.at.getTime() - a.at.getTime());
    },
    // (In one request: stopped halfway, it leaves no file)
    write: (name) => bucket.file(`pending/${name}`).createWriteStream({ resumable: false, contentType: "application/gzip", preconditionOpts }),
    readPending: (name) => bucket.file(`pending/${name}`).createReadStream(),
    readKept: (name) => bucket.file(`backups/${name}`).createReadStream(),
    async keep(name, counts) {
      try {
        await bucket.file(`pending/${name}`).copy(bucket.file(`backups/${name}`), {
          contentType: "application/gzip",
          metadata: { counts: JSON.stringify(counts) },
          preconditionOpts,
        });
      } catch (error) {
        // Already there: Google kept it, its answer was lost, and the
        // library asked again
        if ((error as { code?: unknown })?.code !== 412) throw error;
      }
    },
  };
};
