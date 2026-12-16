import { describe, expect, it, vi } from "vitest";
import type { MongoMemoryServer } from "mongodb-memory-server";
import { startDatabase } from "./startDatabase.js";

// Two test files starting at once can be handed the same free port; the
// second's mongod then stops with "already in use" (CI, 4 December). It's
// tried again on a new port, and any other error still fails the file.
// (tasks/review-small-fixes-plan.md, PR 2)
const server = {} as MongoMemoryServer;
const taken = () => Object.assign(new Error('Port "43465" already in use'), { name: "StdoutInstanceError" });

describe("starting the test database", () => {
  it("tries again when the port was taken", async () => {
    const create = vi.fn().mockRejectedValueOnce(taken()).mockResolvedValueOnce(server);
    await expect(startDatabase(create)).resolves.toBe(server);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("gives up after three tries", async () => {
    const create = vi.fn().mockRejectedValue(taken());
    await expect(startDatabase(create)).rejects.toThrow("already in use");
    expect(create).toHaveBeenCalledTimes(3);
  });

  it("doesn't try again for any other error", async () => {
    const create = vi.fn().mockRejectedValue(new Error("mongod not found"));
    await expect(startDatabase(create)).rejects.toThrow("mongod not found");
    expect(create).toHaveBeenCalledTimes(1);
  });
});
