// Staging's start-up check (ExecStartPre in 10-staging-no-ollama.conf,
// tasks/claude-ollama-gate-plan.md): staging's worker starts only when the
// lock on its service blocks this machine's own and private addresses.
//
// The lock drops packets. A UDP send to a blocked address fails at once
// with "not permitted" (EPERM); without the lock it goes out. So every send
// must be refused. A TCP try to Ollama's port is an extra: a connection, or
// "connection refused", means the lock is off. A time-out fits the lock
// being on (a dropped TCP packet just goes unanswered).
import dgram from "node:dgram";
import net from "node:net";
import { pathToFileURL } from "node:url";

export const UDP_TARGETS = ["127.0.0.1", "::1", "172.17.0.1", "10.0.0.1", "192.168.0.1", "100.64.0.1", "169.254.169.254"];
// A machine with IPv6 turned off can't send to ::1 at all: that's blocked too
const NO_IPV6 = new Set(["EAFNOSUPPORT", "EADDRNOTAVAIL"]);
const TCP_MS = 2_000;

// "sent", or the error's code
export const sendUdp = (to) =>
  new Promise((resolve) => {
    let socket;
    try {
      socket = dgram.createSocket(net.isIPv6(to) ? "udp6" : "udp4");
    } catch (error) {
      return resolve(error?.code || "error");
    }
    socket.on("error", (error) => {
      socket.close();
      resolve(error?.code || "error");
    });
    socket.send(Buffer.from([0]), 9, to, (error) => {
      socket.close();
      resolve(error ? error.code || "error" : "sent");
    });
  });

// "connected", "timeout", or the error's code
export const tryTcp = ({ host, port }) =>
  new Promise((resolve) => {
    const socket = net.connect(port, host);
    const finish = (result) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => finish("timeout"), TCP_MS);
    socket.once("connect", () => finish("connected"));
    socket.once("error", (error) => finish(error?.code || "error"));
  });

export const check = async ({ sendUdp: send = sendUdp, tryTcp: tcp = tryTcp, targets = UDP_TARGETS, ollama = { host: "127.0.0.1", port: 434 } } = {}) => {
  for (const to of targets) {
    const got = await send(to);
    if (got === "EPERM" || (to === "::1" && NO_IPV6.has(got))) continue;
    return { ok: false, why: `${to} ${got}` };
  }
  const got = await tcp(ollama);
  if (got === "connected" || got === "ECONNREFUSED") return { ok: false, why: `tcp ${got}` };
  return { ok: true };
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await check();
  if (result.ok) {
    console.log(JSON.stringify({ event: "ollama-blocked" }));
  } else {
    console.error(JSON.stringify({ event: "ollama-reachable", why: result.why }));
    console.error("Staging's worker could reach Ollama directly, so it won't start. See README.md, \"The gate\".");
    process.exit(1);
  }
}
