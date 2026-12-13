import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SenseFinder from "./SenseFinder";

// jsdom has no scrollIntoView: a stand-in for these tests only
const scroll = vi.fn();
beforeEach(() => {
  scroll.mockClear();
  Element.prototype.scrollIntoView = scroll;
});
afterAll(() => {
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("the sense finder's row", () => {
  // On a phone the row scrolls sideways; the browser doesn't bring a
  // half-hidden button in when the keyboard reaches it
  it("scrolls a sense button fully into sight when the keyboard reaches it", async () => {
    render(<SenseFinder sense={null} found={0} onPick={() => {}} />);

    await userEvent.tab();
    await userEvent.tab();

    const hear = screen.getByRole("button", { name: "Hear" });
    expect(hear).toHaveFocus();
    expect(scroll).toHaveBeenLastCalledWith({ block: "nearest", inline: "nearest" });
    expect(scroll.mock.contexts.at(-1)).toBe(hear);
  });

  // A press near a half-hidden button's edge must land on it, not on the
  // gap the row would scroll under the finger
  it("doesn't scroll for a press", () => {
    const pick = vi.fn();
    render(<SenseFinder sense={null} found={0} onPick={pick} />);
    const smell = screen.getByRole("button", { name: "Smell" });
    // A press's focus isn't the keyboard's
    vi.spyOn(smell, "matches").mockImplementation((q) => q !== ":focus-visible");

    fireEvent.focus(smell);
    fireEvent.click(smell);

    expect(scroll).not.toHaveBeenCalled();
    expect(pick).toHaveBeenCalledWith("smell");
  });
});
