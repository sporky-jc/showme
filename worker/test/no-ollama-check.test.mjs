// The start-up check in staging's service: it starts only when the lock
// blocks every address (tasks/claude-ollama-gate-plan.md)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { check, UDP_TARGETS } from "../no-ollama-check.mjs";

const run = (udp, tcp = "timeout") => check({ sendUdp: async (to) => (typeof udp === "function" ? udp(to) : udp), tryTcp: async () => tcp });

describe("the start-up check", () => {
  it("looks at this machine, Docker's gateway and each private range, and no IPv6 private address", () => {
    for (const to of ["127.0.0.1", "::1", "172.17.0.1"]) assert.ok(UDP_TARGETS.includes(to));
    assert.ok(UDP_TARGETS.some((t) => t.startsWith("10.")));
    assert.ok(UDP_TARGETS.some((t) => t.startsWith("192.168.")));
    assert.ok(UDP_TARGETS.some((t) => t.startsWith("100.64.")));
    assert.ok(!UDP_TARGETS.some((t) => /^f[cd]/i.test(t)));
  });
  it("looks at the cloud's metadata address too", () => {
    assert.ok(UDP_TARGETS.includes("169.254.169.254"));
  });
  it("a machine with no IPv6 at all counts ::1 as blocked, and only ::1", async () => {
    assert.equal((await run((to) => (to === "::1" ? "EAFNOSUPPORT" : "EPERM"))).ok, true);
    assert.equal((await run((to) => (to === "127.0.0.1" ? "EAFNOSUPPORT" : "EPERM"))).ok, false);
  });
  it("passes when every send is refused as not permitted, and TCP times out", async () => {
    assert.deepEqual(await run("EPERM", "timeout"), { ok: true });
  });
  it("fails when one send gets through", async () => {
    const got = await run((to) => (to === "172.17.0.1" ? "sent" : "EPERM"));
    assert.equal(got.ok, false);
  });
  it("fails on any other send error", async () => {
    assert.equal((await run("ENETUNREACH")).ok, false);
  });
  it("fails when TCP connects or is refused: the lock is off", async () => {
    assert.equal((await run("EPERM", "connected")).ok, false);
    assert.equal((await run("EPERM", "ECONNREFUSED")).ok, false);
  });
  it("passes when TCP is not permitted either", async () => {
    assert.equal((await run("EPERM", "EPERM")).ok, true);
  });
});
