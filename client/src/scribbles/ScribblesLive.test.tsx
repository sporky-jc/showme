// Scribbles live: the 3D model where a page asks for it and the device can
// draw it, his picture everywhere else. jsdom can't draw 3D, so the model is
// a stand-in here that records what happens to it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Scribbles from "./index";
import { NAP_AFTER } from "./useNap";

const model = vi.hoisted(() => ({
  made: [] as HTMLCanvasElement[],
  disposed: 0,
  throws: false,
}));
vi.mock("./model/model", () => ({
  Scribbles3D: class {
    constructor(canvas: HTMLCanvasElement) {
      if (model.throws) throw new Error("no WebGL");
      model.made.push(canvas);
    }
    dispose() {
      model.disposed++;
    }
  },
}));

// The device's motion setting, which can change while he is on the page
let lessMotion = false;
const listeners = new Set<() => void>();
const setLessMotion = (on: boolean) =>
  act(() => {
    lessMotion = on;
    listeners.forEach((l) => l());
  });

beforeEach(() => {
  model.made = [];
  model.disposed = 0;
  model.throws = false;
  lessMotion = false;
  listeners.clear();
  vi.stubGlobal("WebGL2RenderingContext", class {});
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    get matches() {
      return lessMotion;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const root = (container: HTMLElement) => container.querySelector(".scribbles")!;
const picture = (container: HTMLElement) => container.querySelector("img");
const canvas = (container: HTMLElement) => container.querySelector("canvas");

// jsdom has no AnimationEvent (see Scribbles.test.tsx)
const animationEnd = (container: HTMLElement, animationName: string) =>
  act(() => {
    for (const type of ["animationend", "webkitAnimationEnd"]) {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, "animationName", { value: animationName });
      root(container).dispatchEvent(event);
    }
  });

describe("Scribbles live", () => {
  it("shows his picture until the model is ready, then the model", async () => {
    const { container } = render(<Scribbles live mood="happy" prop="check" size={110} />);
    expect(picture(container)).toBeInTheDocument();
    // Meanwhile his canvas waits unseen, at its real size, for the model
    expect(canvas(container)).toHaveClass("scribbles__waiting");
    await waitFor(() => expect(picture(container)).not.toBeInTheDocument());
    expect(canvas(container)).not.toHaveClass("scribbles__waiting");
    expect(model.made).toEqual([canvas(container)]);
    expect(canvas(container)).toHaveAttribute("data-mood", "happy");
    expect(canvas(container)).toHaveAttribute("data-prop", "check");
    expect(canvas(container)).toHaveAttribute("width", "110");
  });

  it("leaves his shadow to the live view, but not while the cheer lifts all of it", async () => {
    const shadow = (container: HTMLElement) => container.querySelector(".scribbles__shadow");
    const calm = render(<Scribbles live mood="happy" />).container;
    expect(shadow(calm)).toBeInTheDocument();
    await waitFor(() => expect(picture(calm)).not.toBeInTheDocument());
    expect(shadow(calm)).not.toBeInTheDocument();

    const cheer = render(<Scribbles live mood="happy" reaction="cheer" />).container;
    await waitFor(() => expect(picture(cheer)).not.toBeInTheDocument());
    expect(shadow(cheer)).toBeInTheDocument();
    expect(canvas(cheer)).toHaveAttribute("data-shadow", "0");
    animationEnd(cheer, "scribbles-cheer");
    expect(shadow(cheer)).not.toBeInTheDocument();
    expect(canvas(cheer)).not.toHaveAttribute("data-shadow");
  });

  it("is still the same Scribbles to screen readers and pages", async () => {
    const { container } = render(<Scribbles live mood="thinking" />);
    await waitFor(() => expect(model.made).toHaveLength(1));
    expect(screen.getByRole("img", { name: "Scribbles the pencil" })).toBe(root(container));
    expect(root(container)).toHaveClass("scribbles", "scribbles--thinking", "scribbles--live");
    expect(root(container)).toHaveAttribute("data-mood", "thinking");
  });

  it("tells the model when his mood changes, without starting it again", async () => {
    const { container, rerender } = render(<Scribbles live mood="idle" />);
    await waitFor(() => expect(model.made).toHaveLength(1));
    rerender(<Scribbles live mood="worried" />);
    expect(canvas(container)).toHaveAttribute("data-mood", "worried");
    expect(model.made).toHaveLength(1);
    expect(model.disposed).toBe(0);
  });

  it("lets the model go when he leaves the page", async () => {
    const { unmount } = render(<Scribbles live />);
    await waitFor(() => expect(model.made).toHaveLength(1));
    unmount();
    expect(model.disposed).toBe(1);
  });

  it("doesn't start the model if he leaves before it loads", async () => {
    const { unmount } = render(<Scribbles live />);
    unmount();
    await act(() => import("./model/model"));
    expect(model.made).toHaveLength(0);
  });

  it("goes back to his picture when the model can't draw", async () => {
    const { container } = render(<Scribbles live />);
    await waitFor(() => expect(model.made).toHaveLength(1));
    act(() => {
      canvas(container)!.dispatchEvent(new Event("scribbles-fallback", { bubbles: true }));
    });
    expect(picture(container)).toBeInTheDocument();
    expect(canvas(container)).not.toBeInTheDocument();
    // He has already moved, so the picture doesn't start its own moves
    expect(root(container)).toHaveClass("scribbles--live");
    expect(model.disposed).toBe(1);
  });

  it("shows his picture when the model won't start", async () => {
    model.throws = true;
    const { container } = render(<Scribbles live />);
    await waitFor(() => expect(canvas(container)).not.toBeInTheDocument());
    expect(picture(container)).toBeInTheDocument();
  });

  it("is his still picture for a device that asks for less motion", () => {
    lessMotion = true;
    const { container } = render(<Scribbles live />);
    expect(canvas(container)).not.toBeInTheDocument();
    expect(root(container)).not.toHaveClass("scribbles--live");
    expect(model.made).toHaveLength(0);
  });

  it("stops moving as soon as less motion is turned on", async () => {
    const { container } = render(<Scribbles live />);
    await waitFor(() => expect(model.made).toHaveLength(1));
    setLessMotion(true);
    expect(picture(container)).toBeInTheDocument();
    expect(model.disposed).toBe(1);
  });

  it("is his picture where the browser can't draw 3D or say how much motion is wanted", () => {
    vi.stubGlobal("WebGL2RenderingContext", undefined);
    const { container, unmount } = render(<Scribbles live />);
    expect(canvas(container)).not.toBeInTheDocument();
    unmount();
    vi.stubGlobal("WebGL2RenderingContext", class {});
    vi.stubGlobal("matchMedia", undefined);
    expect(canvas(render(<Scribbles live />).container)).not.toBeInTheDocument();
  });

  it("is his picture on pages that don't ask for him live", () => {
    const { container } = render(<Scribbles />);
    expect(canvas(container)).not.toBeInTheDocument();
    expect(model.made).toHaveLength(0);
  });

  it("hands his moves to the model, and keeps his eyes still while he has them", async () => {
    const moves = { act: "taste:1", state: "typing", key: 3 };
    const { container, rerender } = render(<Scribbles live size={110} moves={moves} />);
    await waitFor(() => expect(model.made).toHaveLength(1));
    const el = canvas(container)!;
    expect(el.dataset).toMatchObject({ act: "taste:1", state: "typing", key: "3", follow: "0" });
    rerender(<Scribbles live size={110} />);
    expect(el.dataset.act).toBeUndefined();
    expect(el.dataset.follow).toBeUndefined();
  });

  it("wears his stickers in 3D, not on his picture", async () => {
    const { container } = render(<Scribbles live stickers={["see", "hear"]} />);
    await waitFor(() => expect(model.made).toHaveLength(1));
    expect(canvas(container)!.dataset.stickers).toBe("see,hear");
    setLessMotion(true);
    expect(container.querySelector("[data-stickers]")).toBeNull();
  });

  describe("confetti", () => {
    const endJump = (container: HTMLElement) => animationEnd(container, "scribbles-cheer");

    it("comes after his cheer, once the model is ready, and a press doesn't take it away", async () => {
      const { container } = render(<Scribbles live mood="happy" reaction="cheer" onPoke={() => {}} />);
      await waitFor(() => expect(picture(container)).not.toBeInTheDocument());
      expect(canvas(container)!.dataset.act).toBeUndefined();
      endJump(container);
      expect(canvas(container)!.dataset.act).toBe("cheer");
      fireEvent.click(container.querySelector("button")!);
      expect(canvas(container)!.dataset.act).toBe("cheer");
    });

    it("waits for a slow model", async () => {
      const { container } = render(<Scribbles live reaction="cheer" />);
      endJump(container);
      expect(canvas(container)!.dataset.act).toBeUndefined();
      await waitFor(() => expect(canvas(container)!.dataset.act).toBe("cheer"));
    });

    it("doesn't come back after less motion is turned on and off", async () => {
      const { container } = render(<Scribbles live reaction="cheer" />);
      endJump(container);
      await waitFor(() => expect(canvas(container)!.dataset.act).toBe("cheer"));
      setLessMotion(true);
      expect(canvas(container)).toBeNull();
      setLessMotion(false);
      await waitFor(() => expect(picture(container)).not.toBeInTheDocument());
      expect(canvas(container)!.dataset.act).toBeUndefined();
    });

    it("never comes after a nod, or without a cheer", async () => {
      const { container } = render(<Scribbles live reaction="catch" />);
      await waitFor(() => expect(picture(container)).not.toBeInTheDocument());
      animationEnd(container, "scribbles-gotit");
      expect(canvas(container)!.dataset.act).toBeUndefined();
    });
  });

  describe("nap", () => {
    // What the model sees: his canvas's data-state at each change, read the
    // way the model reads it (a MutationObserver)
    const watch = (el: HTMLElement) => {
      const seen: string[] = [];
      new MutationObserver(() => seen.push(el.dataset.state ?? "")).observe(el, { attributeFilter: ["data-state"] });
      return seen;
    };
    let hidden = false;
    const show = (on: boolean) => {
      hidden = !on;
      fireEvent(document, new Event("visibilitychange"));
    };
    const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const napper = async (more = {}) => {
      const view = render(<Scribbles live naps {...more} />);
      await waitFor(() => expect(picture(view.container)).not.toBeInTheDocument());
      const el = canvas(view.container)!;
      // From here the clock only moves when a test moves it
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
      fireEvent.pointerMove(window);
      return { ...view, el, seen: watch(el) };
    };
    beforeEach(() => {
      hidden = false;
      vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it("starts after 2 minutes with no sign of the student, and ends at the next one", async () => {
      const { el, seen } = await napper();
      await later(NAP_AFTER - 1);
      expect(el.dataset.state).toBeUndefined();
      await later(1);
      expect(el.dataset.state).toBe("sleep");
      fireEvent.pointerMove(window);
      await later(0);
      expect(seen).toEqual(["sleep", ""]);
    });

    it.each(["pointerMove", "pointerDown", "click", "keyDown", "scroll"] as const)("is put off by a %s", async (sign) => {
      const { el } = await napper();
      await later(NAP_AFTER - 1);
      fireEvent[sign](window);
      await later(NAP_AFTER - 1);
      expect(el.dataset.state).toBeUndefined();
      await later(1);
      expect(el.dataset.state).toBe("sleep");
    });

    it("goes on in a hidden tab, until it shows again", async () => {
      const { el, seen } = await napper();
      show(false);
      await later(NAP_AFTER);
      fireEvent.scroll(window);
      await later(0);
      expect(el.dataset.state).toBe("sleep");
      show(true);
      await later(0);
      expect(seen).toEqual(["sleep", ""]);
    });

    it("still ends in a stretch when the device slept and stopped the timer", async () => {
      const { seen } = await napper();
      show(false);
      vi.setSystemTime(Date.now() + NAP_AFTER);
      show(true);
      await later(0);
      expect(seen).toEqual(["sleep", ""]);
      // and doesn't fall asleep again with the student there
      await later(NAP_AFTER - 1);
      expect(seen).toHaveLength(2);
    });

    it("still ends in a stretch when the late timer and the student come together", async () => {
      const { seen } = await napper();
      act(() => {
        vi.advanceTimersByTime(NAP_AFTER);
        window.dispatchEvent(new Event("pointermove"));
      });
      await later(0);
      expect(seen).toEqual(["sleep", ""]);
    });

    it("comes again the next time the student goes", async () => {
      const { seen } = await napper();
      for (const _ of [1, 2]) {
        await later(NAP_AFTER);
        fireEvent.keyDown(window);
        await later(0);
      }
      expect(seen).toEqual(["sleep", "", "sleep", ""]);
    });

    it("doesn't keep a press from giving its tip", async () => {
      const onPoke = vi.fn();
      const { container, el } = await napper({ onPoke });
      await later(NAP_AFTER);
      fireEvent.click(container.querySelector("button")!);
      expect(onPoke).toHaveBeenCalledOnce();
      await later(0);
      expect(el.dataset.state).toBeUndefined();
    });

    it("ends when he gets something to do, and doesn't start while he has it", async () => {
      const { el, rerender } = await napper();
      await later(NAP_AFTER);
      rerender(<Scribbles live naps mood="thinking" />);
      expect(el.dataset.state).toBeUndefined();
      await later(NAP_AFTER * 2);
      expect(el.dataset.state).toBeUndefined();
    });

    it("isn't for pages that don't ask, and is over when less motion is turned on and off", async () => {
      const { container, rerender } = await napper();
      await later(NAP_AFTER);
      setLessMotion(true);
      expect(canvas(container)).toBeNull();
      setLessMotion(false);
      expect(canvas(container)!.dataset.state).toBeUndefined();
      rerender(<Scribbles live />);
      await later(NAP_AFTER * 2);
      expect(canvas(container)!.dataset.state).toBeUndefined();
    });

    it("leaves no timer when he leaves the page", async () => {
      const { unmount } = await napper();
      const off = vi.spyOn(window, "removeEventListener");
      unmount();
      // Nor does the tab showing again start one
      show(true);
      expect(vi.getTimerCount()).toBe(0);
      expect(off.mock.calls.map(([name]) => name)).toEqual(expect.arrayContaining(["pointermove", "pointerdown", "click", "keydown", "scroll"]));
    });
  });

  it("plays no moves on his picture", () => {
    lessMotion = true;
    const { container } = render(<Scribbles live size={110} moves={{ act: "taste:1", state: "", key: 0 }} />);
    expect(canvas(container)).toBeNull();
    expect(root(container).querySelector("[data-act]")).toBeNull();
  });
});
