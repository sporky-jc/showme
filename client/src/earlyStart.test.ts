import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageScript } from "./earlyStart";

// The tiny script vite.config.ts puts at the top of index.html: on a fresh
// load it starts a page's requests before the app's code has downloaded.

const remember = (user: object | null) => {
  if (user === null) localStorage.removeItem("persist:root");
  else localStorage.setItem("persist:root", JSON.stringify({ user: JSON.stringify(user) }));
};
const run = (address: string, byAddress: Parameters<typeof pageScript>[0]) => {
  window.history.pushState({}, "", address);
  new Function(pageScript(byAddress))();
};
const kid = { id: "kid-1", firstName: "Ada", role: "kid", isAdmin: false };
const pages = { "/write": { links: [], studentRequests: ["/MyPage"] } };

let fetched: string[];
beforeEach(() => {
  fetched = [];
  vi.stubGlobal("fetch", (path: string) => {
    fetched.push(path);
    return Promise.resolve(new Response("[]"));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  delete window.earlyRequests;
  delete window.earlyRequestsFor;
  window.history.pushState({}, "", "/");
});

describe("the script at the top of index.html", () => {
  it("starts a page's requests and leaves them for the app", () => {
    run("/gallery", { "/gallery": { links: [], requests: ["/Collections", "/features"] } });

    expect(fetched).toEqual(["/api/Collections", "/api/features"]);
    expect(Object.keys(window.earlyRequests!)).toEqual(["/Collections", "/features"]);
  });

  it("starts a kid's own requests when this browser remembers a kid, noting for whom", () => {
    remember(kid);
    run("/Write/", pages);

    expect(fetched).toEqual(["/api/MyPage"]);
    expect(window.earlyRequests!["/MyPage"]).toBeDefined();
    expect(window.earlyRequestsFor).toEqual({ "/MyPage": "kid-1" });
  });

  it.each([
    ["nobody is remembered (a visitor)", null],
    ["a grown-up is remembered", { id: "g-1", role: "grownUp", isAdmin: false }],
    ["a login with no id is remembered", { firstName: "Ada", role: "kid" }],
  ])("starts no kid's requests when %s", (_, user) => {
    remember(user);
    run("/write", pages);

    expect(fetched).toEqual([]);
    expect(window.earlyRequests).toBeUndefined();
  });

  it("starts no kid's requests when what's remembered can't be read", () => {
    localStorage.setItem("persist:root", "{not json");
    run("/write", pages);

    expect(fetched).toEqual([]);
  });

  it("still adds a page's links for a visitor", () => {
    run("/write", { "/write": { links: [{ rel: "modulepreload", href: "/assets/Write.js" }], studentRequests: ["/MyPage"] } });

    expect(document.head.querySelector('link[href="/assets/Write.js"]')).not.toBeNull();
    expect(fetched).toEqual([]);
  });
});
