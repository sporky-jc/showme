import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import Scribbles from "./index";

// jsdom has no AnimationEvent, so the name is set on a plain event. React
// listens for the prefixed name where the browser has no unprefixed
// animation (as in jsdom), so both are sent.
const animationEnd = (element: Element, animationName: string) =>
  act(() => {
    for (const type of ["animationend", "webkitAnimationEnd"]) {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, "animationName", { value: animationName });
      element.dispatchEvent(event);
    }
  });

const root = (container: HTMLElement) => container.querySelector(".scribbles")!;
const picture = (container: HTMLElement) => container.querySelector("img")!;

describe("Scribbles", () => {
  it("is an image called Scribbles the pencil", () => {
    render(<Scribbles />);
    expect(screen.getByRole("img", { name: "Scribbles the pencil" })).toBeInTheDocument();
  });

  it("is hidden from screen readers when decorative", () => {
    const { container } = render(<Scribbles decorative />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(root(container)).toHaveAttribute("aria-hidden", "true");
  });

  it("has a picture that says nothing of its own", () => {
    const { container } = render(<Scribbles />);
    // The name is on his outside; the picture inside is not read twice
    expect(picture(container)).toHaveAttribute("alt", "");
  });

  it("keeps his shape at any size", () => {
    const { container } = render(<Scribbles size={210} />);
    expect(picture(container)).toHaveAttribute("width", "210");
    expect(picture(container)).toHaveAttribute("height", "273");
    // The page's CSS may set a different width; the picture fills it
    expect(container.querySelector(".scribbles")).toHaveStyle("--scribbles-size: 210px");
  });

  it.each(["idle", "happy", "thinking", "worried"] as const)("shows the %s mood", (mood) => {
    const { container } = render(<Scribbles mood={mood} />);
    expect(root(container)).toHaveClass(`scribbles--${mood}`);
    expect(root(container)).toHaveAttribute("data-mood", mood);
  });

  it.each([
    ["idle", "none"],
    ["happy", "check"],
    ["thinking", "note"],
    ["worried", "tape"],
  ] as const)("shows the picture for %s holding %s, sharp on any screen", (mood, prop) => {
    const { container } = render(<Scribbles mood={mood} prop={prop} />);
    const img = picture(container);
    expect(img.getAttribute("src")).toBe(`/scribbles/${mood}-${prop}@1x.webp`);
    expect(img.getAttribute("srcset")).toBe(`/scribbles/${mood}-${prop}@2x.webp 2x`);
  });

  it("holds the prop for the page's job, and nothing by default", () => {
    const { container, rerender } = render(<Scribbles />);
    expect(container.querySelector("[data-held]")).toBeNull();
    for (const prop of ["note", "check", "tape"] as const) {
      rerender(<Scribbles prop={prop} />);
      expect(container.querySelectorAll("[data-held]")).toHaveLength(1);
      expect(container.querySelector(`[data-held="${prop}"]`)).not.toBeNull();
    }
  });

  it("reacts once, then goes back to his mood", () => {
    const { container } = render(<Scribbles mood="thinking" prop="note" reaction="catch" />);
    const el = root(container);
    expect(el).toHaveClass("scribbles--thinking", "scribbles--catch");
    // Another animation ending doesn't stop it
    animationEnd(el, "scribbles-ponder");
    expect(el).toHaveClass("scribbles--catch");
    animationEnd(el, "scribbles-gotit");
    expect(el).not.toHaveClass("scribbles--catch");
    expect(el).toHaveClass("scribbles--thinking");
  });

  it("shows sparks only while cheering", () => {
    const { container } = render(<Scribbles mood="happy" prop="check" reaction="cheer" />);
    const el = root(container);
    expect(el).toHaveClass("scribbles--cheer");
    expect(container.querySelector("[data-sparks]")).not.toBeNull();
    animationEnd(el, "scribbles-cheer");
    expect(container.querySelector("[data-sparks]")).toBeNull();
  });

  it("doesn't react unless asked", () => {
    const { container } = render(<Scribbles mood="happy" />);
    expect(root(container)).not.toHaveClass("scribbles--catch");
    expect(root(container)).not.toHaveClass("scribbles--cheer");
  });
});

describe("Scribbles' motion", () => {
  const css = readFileSync(resolve(__dirname, "scribbles.css"), "utf8");

  it("plays each mood a few times, then holds still", () => {
    const loops = css.match(/animation:[^;]*\binfinite\b/g);
    expect(loops).toBeNull();
  });

  it("settles within 5 seconds in every mood", () => {
    const moods = [...css.matchAll(/animation: (scribbles-\w+) ([\d.]+)s [\w-]+ (\d+);/g)];
    expect(moods.map((m) => m[1]).sort()).toEqual(
      ["scribbles-bob", "scribbles-hop", "scribbles-ponder", "scribbles-wobble"],
    );
    for (const [, , seconds, times] of moods) expect(Number(seconds) * Number(times)).toBeLessThanOrEqual(5);
  });

  it("fills the width his page gives him", () => {
    expect(css).toMatch(/\.scribbles \{[^}]*width: var\(--scribbles-size/);
    expect(css).toMatch(/\.scribbles \{[^}]*flex: none;/);
    expect(css).toMatch(/\.scribbles__body img \{[^}]*width: 100%;[^}]*height: auto;/);
  });

  it("stops every motion under reduced motion", () => {
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).not.toBe(css);
    // Last in the file, so it wins over the moods' rules of the same weight
    const after = block.slice(block.indexOf("\n}") + 2);
    expect(after.trim()).toBe("");
    // Named inside .scribbles, so it beats .scribbles--happy .scribbles__body
    expect(block).toMatch(/\.scribbles \.scribbles__body \{\s*animation: none;/);
    expect(block).toMatch(/\.scribbles \.scribbles__shadow,/);
    expect(block).toMatch(/\.scribbles__sparks[\s\S]*display: none/);
  });
});
