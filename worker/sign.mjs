// The "production is reading" sign (tasks/claude-workers-take-turns-plan.md).
// A Linux abstract socket: a name only programs in this machine's own
// network space can see (not containers with their own network), with no file behind it. Any of
// them can look at it or take the name first: that only delays staging's
// worker, never production's. The kernel takes it down the moment its holder stops or dies,
// so nothing can leave it stuck. Nothing is read from it or sent over it:
// every connection is closed at once. It isn't a network port.
import { randomUUID } from "node:crypto";
import net from "node:net";

export const SIGN_NAME = "\0showme-scribbles-production-reading";
const LOOK_MS = 2_000;

// Puts the sign up: { down() }, or null when the name is already taken
// (or the machine can't hold one). down() never waits on anything.
export const putUp = (name = SIGN_NAME) =>
  new Promise((resolve) => {
    const server = net.createServer((socket) => socket.destroy());
    server.once("error", () => resolve(null));
    server.listen(name, () => {
      server.unref();
      resolve({ down: () => server.close() });
    });
  });

// Is the sign up? Only "nobody there" (ECONNREFUSED) means no: anything
// else, an error or no answer in time, means yes, so staging's worker steps
// aside when in doubt.
// Abstract names are Linux only: elsewhere (trying the worker out on a
// Mac) there's no sign to look for.
export const isUp = (name = SIGN_NAME) =>
  new Promise((resolve) => {
    if (process.platform !== "linux" && name.startsWith("\0")) return resolve(false);
    let done = false;
    const finish = (up) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(up);
    };
    const socket = net.connect(name);
    const timer = setTimeout(() => finish(true), LOOK_MS);
    socket.once("connect", () => finish(true));
    socket.once("error", (error) => finish(error?.code !== "ECONNREFUSED"));
  });

// Can this Node use the sign at all? Some builds can't (Ubuntu 24.04's own
// Node 18), and then staging would step aside forever and production's sign
// would never go up. Tried at start-up with a made-up name: it must go up
// and be seen, and another name must not be (some old builds see every name
// as the same one).
export const works = async (sign = { putUp, isUp }) => {
  if (process.platform !== "linux") return true;
  const name = `\0showme-scribbles-start-check-${randomUUID()}`;
  const held = await sign.putUp(name);
  if (!held) return false;
  const seen = await sign.isUp(name);
  const otherSeen = await sign.isUp(`${name}-other`);
  held.down();
  return seen && !otherSeen;
};
