// Where a page lets kids press him for a tip, he is a real button. A press
// tells the page (which changes the words) and plays his "catch" nod once,
// never over a nod or cheer already playing, and never under reduced motion.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Scribbles from "./index";

const motion = (less: boolean) =>
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: less,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
afterEach(() => {
  vi.unstubAllGlobals();
});

// jsdom has no AnimationEvent (see Scribbles.test.tsx)
const animationEnd = (element: Element, animationName: string) =>
  act(() => {
    for (const type of ["animationend", "webkitAnimationEnd"]) {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, "animationName", { value: animationName });
      element.dispatchEvent(event);
    }
  });

// Him, around the button
const him = () => document.querySelector(".scribbles")!;

const Page = ({
  onPoke = () => {},
  reaction,
}: {
  onPoke?: () => void;
  reaction?: "cheer";
}) => (
  <>
    <Scribbles mood="idle" onPoke={onPoke} hintId="hint" reaction={reaction} />
    <p id="hint">Press him for a tip.</p>
  </>
);

describe("Scribbles you can press", () => {
  it("is a button called Scribbles the pencil that says what it does", () => {
    motion(false);
    render(<Page />);
    const button = screen.getByRole("button", { name: "Scribbles the pencil" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAccessibleDescription("Press him for a tip.");
    expect(him()).toHaveClass("scribbles", "scribbles--idle");
    expect(him()).toHaveAttribute("data-mood", "idle");
    // Only the button has a name: he around it is neither hidden nor a picture
    expect(him()).not.toHaveAttribute("role");
    expect(him()).not.toHaveAttribute("aria-hidden");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("tells the page on every press", async () => {
    motion(false);
    const onPoke = vi.fn();
    render(<Page onPoke={onPoke} />);
    const button = screen.getByRole("button", { name: "Scribbles the pencil" });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(onPoke).toHaveBeenCalledTimes(2);
  });

  it("nods once per press, but not over a nod already playing", async () => {
    motion(false);
    render(<Page />);
    const button = screen.getByRole("button", { name: "Scribbles the pencil" });
    expect(him()).not.toHaveClass("scribbles--catch");
    await userEvent.click(button);
    expect(him()).toHaveClass("scribbles--catch");
    // A second press mid-nod doesn't restart it
    await userEvent.click(button);
    animationEnd(him().querySelector(".scribbles__body")!, "scribbles-gotit");
    expect(him()).not.toHaveClass("scribbles--catch");
    await userEvent.click(button);
    expect(him()).toHaveClass("scribbles--catch");
  });

  it("doesn't cut short a cheer the page started", async () => {
    motion(false);
    render(<Page reaction="cheer" />);
    const button = screen.getByRole("button", { name: "Scribbles the pencil" });
    await userEvent.click(button);
    expect(him()).toHaveClass("scribbles--cheer");
    expect(him()).not.toHaveClass("scribbles--catch");
  });

  it("doesn't nod for a device that asks for less motion, and still tells the page", async () => {
    motion(true);
    const onPoke = vi.fn();
    render(<Page onPoke={onPoke} />);
    const button = screen.getByRole("button", { name: "Scribbles the pencil" });
    await userEvent.click(button);
    expect(him()).not.toHaveClass("scribbles--catch");
    expect(onPoke).toHaveBeenCalledTimes(1);
  });

  it("is still a picture where the page doesn't let you press him", () => {
    render(<Scribbles />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Scribbles the pencil" }),
    ).toBeInTheDocument();
  });

  it("isn't hidden by a page whose words already say what he does", () => {
    render(<Scribbles decorative onPoke={() => {}} />);
    expect(screen.getByRole("button", { name: "Scribbles the pencil" })).toBeInTheDocument();
    expect(him()).not.toHaveAttribute("aria-hidden");
  });

  it("doesn't start again when he can or can't be pressed any more", () => {
    const { rerender } = render(<Scribbles />);
    const [he, body] = [him(), him().querySelector(".scribbles__body")];
    rerender(<Scribbles onPoke={() => {}} />);
    expect(him()).toBe(he);
    rerender(<Scribbles />);
    expect(him().querySelector(".scribbles__body")).toBe(body);
  });

  it("only nods once pressed: his mood plays again when it changes", async () => {
    motion(false);
    const { rerender } = render(<Scribbles mood="happy" onPoke={() => {}} />);
    expect(him()).not.toHaveClass("scribbles--pressed");
    await userEvent.click(screen.getByRole("button"));
    animationEnd(him(), "scribbles-gotit");
    expect(him()).toHaveClass("scribbles--pressed");
    rerender(<Scribbles mood="idle" onPoke={() => {}} />);
    expect(him()).not.toHaveClass("scribbles--pressed");
    rerender(<Scribbles mood="happy" onPoke={() => {}} />);
    expect(him()).not.toHaveClass("scribbles--pressed");
  });
});

describe("Scribbles before he is seen", () => {
  let report: (ratio: number) => void;
  let margin: string | undefined;
  const stopped = vi.fn();
  const observed = () =>
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(tell: IntersectionObserverCallback, options: IntersectionObserverInit) {
          margin = options.rootMargin;
          report = (ratio) =>
            act(() => tell([{ intersectionRatio: ratio } as IntersectionObserverEntry], this as never));
        }
        observe() {}
        disconnect = stopped;
      }
    );

  it("holds his motion until half of him shows above the page's bar, then never again", () => {
    observed();
    document.documentElement.style.scrollPaddingBottom = "84px";
    render(<Scribbles mood="happy" reaction="cheer" />);
    document.documentElement.style.scrollPaddingBottom = "";
    expect(margin).toBe("0px 0px -84px 0px");
    expect(him()).toHaveClass("scribbles--unseen");
    report(0.2);
    expect(him()).toHaveClass("scribbles--unseen", "scribbles--cheer");
    report(0.6);
    expect(him()).not.toHaveClass("scribbles--unseen");
    expect(him()).toHaveClass("scribbles--cheer");
    expect(stopped).toHaveBeenCalled();
  });

  it("moves at once where the browser can't say", () => {
    render(<Scribbles mood="happy" />);
    expect(him()).not.toHaveClass("scribbles--unseen");
  });
});
