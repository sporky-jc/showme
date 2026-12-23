// Scribbles live: the 3D model where a page asks for it and the device can
// draw it, his picture everywhere else. jsdom can't draw 3D, so the model is
// a stand-in here that records what happens to it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Scribbles from "./index";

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
    // jsdom has no AnimationEvent (see Scribbles.test.tsx)
    const animationEnd = (container: HTMLElement, animationName: string) =>
      act(() => {
        for (const type of ["animationend", "webkitAnimationEnd"]) {
          const event = new Event(type, { bubbles: true });
          Object.defineProperty(event, "animationName", { value: animationName });
          root(container).dispatchEvent(event);
        }
      });
    const endJump = (container: HTMLElement) => animationEnd(container, "scribbles-cheer");

    it("comes after his cheer, once the model is ready, and a press doesn't take it away", async () => {
      const { container } = render(<Scribbles live mood="happy" reaction="cheer" onPoke={() => {}} />);
      await waitFor(() => expect(picture(container)).not.toBeInTheDocument());
      expect(canvas(container)!.dataset.act).toBeUndefined();
      endJump(container);
      expect(canvas(container)!.dataset.act).toBe("cheer");
      fireEvent.click(root(container));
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

  it("plays no moves on his picture", () => {
    lessMotion = true;
    const { container } = render(<Scribbles live size={110} moves={{ act: "taste:1", state: "", key: 0 }} />);
    expect(canvas(container)).toBeNull();
    expect(root(container).querySelector("[data-act]")).toBeNull();
  });
});
