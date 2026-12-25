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
let said: (HeadersInit | undefined)[];
beforeEach(() => {
  fetched = [];
  said = [];
  vi.stubGlobal("fetch", (path: string, options?: RequestInit) => {
    fetched.push(path);
    said.push(options?.headers);
    return Promise.resolve(new Response("[]"));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  delete window.earlyRequests;
  delete window.earlyRequestsFor;
  window.history.pushState({}, "", "/");
  document.head.querySelectorAll("link").forEach((link) => link.remove());
});

describe("the script at the top of index.html", () => {
  it("starts a page's requests and leaves them for the app", () => {
    run("/gallery", { "/gallery": { links: [], requests: ["/Collections", "/features"] } });

    expect(fetched).toEqual(["/api/Collections", "/api/features"]);
    expect(Object.keys(window.earlyRequests!)).toEqual(["/Collections", "/features"]);
    expect(said).toEqual([undefined, undefined]);
  });

  it("starts a kid's own requests when this browser remembers a kid, noting for whom", () => {
    remember(kid);
    run("/Write/", pages);

    expect(fetched).toEqual(["/api/MyPage"]);
    expect(window.earlyRequests!["/MyPage"]).toBeDefined();
    expect(window.earlyRequestsFor).toEqual({ "/MyPage": "kid-1" });
    // And saying for whom, so the server never answers with another's
    expect(said).toEqual([{ "X-Page-Of": "kid-1" }]);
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

  describe("a visitors-only page (Welcome's photo)", () => {
    const welcome = { "/": { links: [{ rel: "preload", href: "/images/winter.jpg" }], visitorsOnly: true } };
    const photo = () => document.head.querySelector('link[href="/images/winter.jpg"]');

    it("starts for a visitor, and when what's remembered can't be read", () => {
      run("/", welcome);
      expect(photo()).not.toBeNull();
      photo()!.remove();

      localStorage.setItem("persist:root", "{not json");
      run("/", welcome);
      expect(photo()).not.toBeNull();
    });

    it("doesn't start for someone signed in", () => {
      remember(kid);
      run("/", welcome);
      expect(photo()).toBeNull();
    });
  });

  it("keeps a page's addresses from closing the script", () => {
    const script = pageScript({ "/</script><b>": { links: [] } });
    expect(script).not.toContain("</script>");
  });

  it("still adds a page's links for a visitor", () => {
    run("/write", { "/write": { links: [{ rel: "modulepreload", href: "/assets/Write.js" }], studentRequests: ["/MyPage"] } });

    expect(document.head.querySelector('link[href="/assets/Write.js"]')).not.toBeNull();
    expect(fetched).toEqual([]);
  });
});
