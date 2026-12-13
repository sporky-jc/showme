import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SenseFinder from "./SenseFinder";

// jsdom has no scrollIntoView
const scroll = vi.fn();
Element.prototype.scrollIntoView = scroll;
afterEach(() => scroll.mockClear());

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
});
