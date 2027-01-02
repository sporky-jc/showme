import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Navigate, Route, Routes, useNavigate } from "react-router";
import { usePageStart } from "./usePageStart";

// The app keeps its place on a move, so a page used to open as far down as
// the last one was, and every page had the same name on its tab
function App({ checkIn = 0 }: { checkIn?: number }) {
  usePageStart(checkIn);
  const navigate = useNavigate();
  return (
    <>
      <Link to="/Sets">Sets</Link>
      <Link to="/Sets?again">Same page</Link>
      <Link to="/Write/s1">One</Link>
      <Link to="/Write/s2">Two</Link>
      <Link to="/MyPage">Old address</Link>
      <Link to="/tester">No title here</Link>
      <button onClick={() => navigate(-1)}>Back</button>
      <button onClick={() => navigate(1)}>Forward</button>
      <Routes>
        <Route path="/MyPage" element={<Navigate to="/MySentences" replace />} />
        <Route path="*" element={null} />
      </Routes>
    </>
  );
}
const open = (checkIn?: number, route = "/") =>
  render(<App checkIn={checkIn} />, { wrapper: ({ children }) => <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter> });
const press = (name: string) => userEvent.click(screen.getByText(name));

describe("usePageStart", () => {
  // New browsers answer with a promise, as here
  const scrollTo = vi.fn(() => Promise.resolve());
  beforeEach(() => {
    scrollTo.mockClear();
    vi.stubGlobal("scrollTo", scrollTo);
    document.title = "Show ME";
  });
  afterEach(() => vi.unstubAllGlobals());

  it("opens a page at its top, but not on the first load", async () => {
    open();
    expect(scrollTo).not.toHaveBeenCalled();
    await press("Sets");
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, left: 0, behavior: "instant" });
  });

  // Home is short until its sentences load, so the browser's own way back
  // stopped near the top
  describe("Back", () => {
    let grow = () => {};
    const watching = vi.fn();
    const scrollBy = (y: number) => {
      vi.stubGlobal("scrollY", y);
      window.dispatchEvent(new Event("scroll"));
    };
    beforeEach(() => {
      watching.mockClear();
      vi.stubGlobal("ResizeObserver", class {
        constructor(cb: () => void) { grow = cb; }
        observe() { watching("on"); }
        disconnect() { watching("off"); }
      });
    });
    const leaveAndComeBack = async () => {
      open();
      scrollBy(900);
      await press("Sets");
      scrollBy(0);
      scrollTo.mockClear();
      await press("Back");
    };

    it("goes to where the page was left, once it has grown that tall", async () => {
      await leaveAndComeBack();
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 900, left: 0, behavior: "instant" });
      expect(watching).toHaveBeenLastCalledWith("on");
      vi.stubGlobal("scrollY", 900);
      grow();
      expect(watching).toHaveBeenLastCalledWith("off");
    });

    it("gives up when the reader moves the page themselves", async () => {
      await leaveAndComeBack();
      window.dispatchEvent(new Event("wheel"));
      expect(watching).toHaveBeenLastCalledWith("off");
    });

    // Quick presses: half way back isn't where the page was left
    it("still knows the place when Back is pressed again on the way", async () => {
      await leaveAndComeBack();
      scrollBy(100);
      await press("Forward");
      scrollTo.mockClear();
      await press("Back");
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 900, left: 0, behavior: "instant" });
    });

    it("keeps the place when the page's own link is pressed", async () => {
      open(0, "/Sets");
      scrollBy(900);
      await press("Sets");
      await press("One");
      scrollBy(0);
      await press("Back");
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 900, left: 0, behavior: "instant" });
    });

    it("leaves a page that was left at its top", async () => {
      open();
      await press("Sets");
      scrollTo.mockClear();
      await press("Back");
      expect(document.title).toBe("Show ME");
      expect(scrollTo).not.toHaveBeenCalled();
    });
  });

  it("stays put when the page is the same, and not from one sentence to another", async () => {
    open(0, "/Sets");
    await press("Same page");
    expect(scrollTo).not.toHaveBeenCalled();
    await press("One");
    await press("Two");
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it("names the tab after the page, past an old address too", async () => {
    open();
    expect(document.title).toBe("Show ME");
    await press("Sets");
    expect(document.title).toBe("Pick your set - Show ME");
    await press("Old address");
    expect(document.title).toBe("My sentences - Show ME");
  });

  it("leaves the title to a page that isn't on the list", async () => {
    open(0, "/Sets");
    document.title = "Its own";
    await press("No title here");
    expect(document.title).toBe("Its own");
  });

  it("keeps a teacher's count first, on every page, and drops it at none", async () => {
    const { rerender } = open(2, "/admin");
    expect(document.title).toBe("(2) Teacher - Show ME");
    await press("Sets");
    expect(document.title).toBe("(2) Pick your set - Show ME");
    rerender(<App checkIn={0} />);
    expect(document.title).toBe("Pick your set - Show ME");
  });
});
