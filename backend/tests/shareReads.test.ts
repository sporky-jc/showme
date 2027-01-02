import { describe, expect, it, vi } from "vitest";
import { shareReads } from "../utils/shareReads.js";

// A read that finishes when told to
const slowRead = () => {
  const outs: { done: (value: string) => void; fail: (error: Error) => void }[] = [];
  const read = vi.fn(() => new Promise<string>((done, fail) => outs.push({ done, fail })));
  return { read, outs };
};
const aMoment = () => new Promise((resolve) => setTimeout(resolve));

describe("shareReads", () => {
  it("reads once for everyone who asks together", async () => {
    const { read, outs } = slowRead();
    const shared = shareReads(read);
    const all = Promise.all([shared(), shared(), shared()]);
    await aMoment();
    expect(read).toHaveBeenCalledTimes(1);
    outs[0].done("list");
    expect(await all).toEqual(["list", "list", "list"]);
  });

  it("gives those who ask during a read the next one, shared", async () => {
    const { read, outs } = slowRead();
    const shared = shareReads(read);
    const before = shared();
    await aMoment();
    const after = Promise.all([shared(), shared()]);
    await aMoment();
    expect(read).toHaveBeenCalledTimes(1);

    outs[0].done("old");
    expect(await before).toBe("old");
    await aMoment();
    expect(read).toHaveBeenCalledTimes(2);
    outs[1].done("new");
    expect(await after).toEqual(["new", "new"]);
  });

  it("tells only those who shared a failed read, and reads again for the next", async () => {
    const { read, outs } = slowRead();
    const shared = shareReads(read);
    const before = shared();
    await aMoment();
    const after = shared();
    outs[0].fail(new Error("database down"));
    await expect(before).rejects.toThrow("database down");
    await aMoment();
    outs[1].done("list");
    expect(await after).toBe("list");
  });

  it("doesn't wait for a read that is stuck", async () => {
    const { read, outs } = slowRead();
    const shared = shareReads(read, 20);
    void shared();
    await aMoment();
    const after = shared();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    outs[1].done("list");
    expect(await after).toBe("list");
  });

  it("reads again for someone who asks later", async () => {
    const read = vi.fn(async () => "list");
    const shared = shareReads(read);
    await shared();
    await shared();
    expect(read).toHaveBeenCalledTimes(2);
  });
});
