import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openPage } from "./newVersion";

// A page's file that is gone (a new version is live) or won't download
const missing = () => Promise.reject(new TypeError("Importing a module script failed."));
const reload = vi.fn();
let online = true;

beforeEach(() => {
  reload.mockClear();
  online = true;
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal("location", { ...window.location, reload });
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("openPage", () => {
  it("hands over the page when its file loads", async () => {
    const page = { default: () => null };
    await expect(openPage(async () => page)).resolves.toBe(page);
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads once for a missing page, then says so if it is still missing", async () => {
    // The first try never answers: the page is on its way out
    void openPage(missing);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    vi.setSystemTime(Date.now() + 9000);
    await expect(openPage(missing)).rejects.toThrow("Importing a module script failed.");
    expect(reload).toHaveBeenCalledTimes(1);
    // Another new version, later on
    vi.setSystemTime(Date.now() + 2000);
    void openPage(missing);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
  });

  it("doesn't reload offline, or when the browser keeps no storage", async () => {
    online = false;
    await expect(openPage(missing)).rejects.toThrow();
    online = true;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await expect(openPage(missing)).rejects.toThrow("Importing a module script failed.");
    expect(reload).not.toHaveBeenCalled();
  });
});
