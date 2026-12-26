import type { mongo } from "mongoose";
import { type CopyList, countsOf, readCopy, writeCopy } from "./copy.js";
import { COPY_ENDING, type Store } from "./store.js";

// The step a save was on, for the log: an error's own words can hold an
// address, so they're never logged
export type SaveStep = "save" | "check" | "keep";

// Save one copy: write it, read it back and check it, and only then keep it.
export const saveCopy = async (
  client: mongo.MongoClient,
  db: mongo.Db,
  store: Store,
  { signal, now = new Date(), onStep }: { signal?: AbortSignal; now?: Date; onStep?: (step: SaveStep) => void } = {}
): Promise<{ name: string; list: CopyList }> => {
  const name = `${now.toISOString().slice(0, 19).replaceAll(":", "-")}Z${COPY_ENDING}`;
  onStep?.("save");
  const written = await writeCopy(client, db, store.write(name), signal);
  onStep?.("check");
  const list = await readCopy(store.readPending(name), { signal });
  if (JSON.stringify(countsOf(list)) !== JSON.stringify(countsOf(written))) throw new Error("The copy isn't what was written");
  // Out of time: not kept, even if it's good
  signal?.throwIfAborted();
  onStep?.("keep");
  await store.keep(name, countsOf(list));
  return { name, list };
};
