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
    expect(button).toHaveClass("scribbles", "scribbles--idle");
    expect(button).toHaveAttribute("data-mood", "idle");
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
    expect(button).not.toHaveClass("scribbles--catch");
    await userEvent.click(button);
    expect(button).toHaveClass("scribbles--catch");
    // A second press mid-nod doesn't restart it
    await userEvent.click(button);
    animationEnd(button.querySelector(".scribbles__body")!, "scribbles-gotit");
    expect(button).not.toHaveClass("scribbles--catch");
    await userEvent.click(button);
    expect(button).toHaveClass("scribbles--catch");
  });

  it("doesn't cut short a cheer the page started", async () => {
    motion(false);
    render(<Page reaction="cheer" />);
    const button = screen.getByRole("button", { name: "Scribbles the pencil" });
    await userEvent.click(button);
    expect(button).toHaveClass("scribbles--cheer");
    expect(button).not.toHaveClass("scribbles--catch");
  });

  it("doesn't nod for a device that asks for less motion, and still tells the page", async () => {
    motion(true);
    const onPoke = vi.fn();
    render(<Page onPoke={onPoke} />);
    const button = screen.getByRole("button", { name: "Scribbles the pencil" });
    await userEvent.click(button);
    expect(button).not.toHaveClass("scribbles--catch");
    expect(onPoke).toHaveBeenCalledTimes(1);
  });

  it("is still a picture where the page doesn't let you press him", () => {
    render(<Scribbles />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Scribbles the pencil" }),
    ).toBeInTheDocument();
  });
});
