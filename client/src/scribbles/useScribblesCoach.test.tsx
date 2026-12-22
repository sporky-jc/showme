// The hook that picks Scribbles' moves as a student writes (moves.ts has the
// rules; here: the timing, the nod per word, and a loaded sentence)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { BULB_PAUSE, PAUSE, useScribblesCoach } from "./useScribblesCoach";

type Props = { text: string; tellWord: string | null; typed: boolean; ideasOpen: boolean };
const start = (props: Partial<Props> = {}) =>
  renderHook((p: Props) => useScribblesCoach(p), {
    initialProps: { text: "", tellWord: null, typed: false, ideasOpen: false, ...props },
  });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("useScribblesCoach", () => {
  it("nods at most once per stretch of typing, so he holds still while a child keeps typing", () => {
    const hook = start();
    const type = (text: string) => hook.rerender({ text, tellWord: null, typed: true, ideasOpen: false });
    type("The ");
    expect(hook.result.current.key).toBe(1);
    type("The snow ");
    type("The snow was ");
    expect(hook.result.current.key).toBe(1);
    expect(hook.result.current.state).toBe("typing");
    // After a 2 s pause the next finished word nods again
    wait(PAUSE);
    type("The snow was cold ");
    expect(hook.result.current.key).toBe(2);
    // Not for a deleted word
    wait(PAUSE);
    type("The snow was ");
    expect(hook.result.current.key).toBe(2);
  });

  it("looks down while typing, then stops", () => {
    const hook = start();
    hook.rerender({ text: "The", tellWord: null, typed: true, ideasOpen: false });
    expect(hook.result.current.state).toBe("typing");
    wait(PAUSE);
    expect(hook.result.current.state).toBe("");
  });

  it("plays a move only once the sentence ends and the typing pauses", () => {
    const hook = start();
    const type = (text: string) => hook.rerender({ text, tellWord: null, typed: true, ideasOpen: false });
    type("The cocoa was yummy");
    wait(PAUSE);
    expect(hook.result.current.act).toBe("");
    type("The cocoa was yummy.");
    wait(PAUSE - 1);
    expect(hook.result.current.act).toBe("");
    wait(1);
    expect(hook.result.current.act).toBe("taste:1");
  });

  it("plays nothing on a calm sentence", () => {
    const hook = start();
    hook.rerender({ text: "My dad hit me and the cocoa was yummy.", tellWord: null, typed: true, ideasOpen: false });
    wait(BULB_PAUSE);
    expect(hook.result.current.act).toBe("");
  });

  it("drops a move that comes within 3 s of the last, and doesn't save it", () => {
    const hook = start();
    const type = (text: string) => hook.rerender({ text, tellWord: null, typed: true, ideasOpen: false });
    type("The cocoa was yummy.");
    wait(PAUSE);
    expect(hook.result.current.act).toBe("taste:1");
    type("The cocoa was yummy. Bees buzzed.");
    wait(PAUSE);
    // 2 s after the last: dropped
    expect(hook.result.current.act).toBe("taste:1");
    // ... and never played later (only the light bulb comes, for the pause)
    wait(10_000);
    expect(hook.result.current.act).not.toMatch(/^hear/);
  });

  it("plays nothing for a loaded sentence, even on the first key after it", () => {
    const loaded = "The snow sparkled on every branch of the tall tree in the park.";
    const hook = start({ text: loaded });
    wait(BULB_PAUSE);
    expect(hook.result.current.act).toBe("");
    hook.rerender({ text: loaded + " ", tellWord: null, typed: true, ideasOpen: false });
    wait(PAUSE);
    expect(hook.result.current.act).toBe("");
    expect(hook.result.current.key).toBe(0);
  });

  it("shows a light bulb after a long pause on a short finished sentence", () => {
    const hook = start();
    hook.rerender({ text: "Bees buzzed.", tellWord: null, typed: true, ideasOpen: false });
    wait(PAUSE);
    expect(hook.result.current.act).toBe("hear:1");
    wait(BULB_PAUSE - PAUSE);
    expect(hook.result.current.act).toBe("idea:2");
  });

  it("scribbles when Need an idea opens, on a finished sentence that isn't calm", () => {
    const hook = start();
    hook.rerender({ text: "Bees buzzed.", tellWord: null, typed: true, ideasOpen: false });
    wait(PAUSE + 3000);
    hook.rerender({ text: "Bees buzzed.", tellWord: null, typed: true, ideasOpen: true });
    expect(hook.result.current.act).toBe("scribble:2");
  });

  it("doesn't scribble on an empty box", () => {
    const hook = start();
    hook.rerender({ text: "", tellWord: null, typed: false, ideasOpen: true });
    expect(hook.result.current.act).toBe("");
  });

  it("plays nothing for an edit earlier in the text, or a delete", () => {
    const loaded = "The snow sparkled.";
    const hook = start({ text: loaded });
    // Typed at the start, before the loaded sentence: its end mark isn't the
    // end of what the child is typing
    hook.rerender({ text: "The cocoa was yummy and he " + loaded, tellWord: null, typed: true, ideasOpen: false });
    wait(BULB_PAUSE);
    expect(hook.result.current.act).toBe("");
    // A delete back to a happy sentence
    hook.rerender({ text: "The cocoa was yummy and he hit me.", tellWord: null, typed: true, ideasOpen: false });
    hook.rerender({ text: "The cocoa was yummy.", tellWord: null, typed: true, ideasOpen: false });
    wait(BULB_PAUSE);
    expect(hook.result.current.act).toBe("");
    expect(hook.result.current.state).toBe("");
  });

  it("plays nothing after an edit in the middle until a new sentence is typed at the end", () => {
    const loaded = "The popcorn was yummy. The cocoa was yummy.";
    const hook = start({ text: loaded });
    const type = (text: string) => hook.rerender({ text, tellWord: null, typed: true, ideasOpen: false });
    type("The popcorn was yummy. He took The cocoa was yummy.");
    type("The popcorn was yummy. He took The cocoa was yummy. ");
    wait(BULB_PAUSE);
    expect(hook.result.current.act).toBe("");
    // The last dot deleted and typed again
    type("The popcorn was yummy. He took The cocoa was yummy");
    type("The popcorn was yummy. He took The cocoa was yummy.");
    wait(BULB_PAUSE);
    expect(hook.result.current.act).toBe("");
    // A whole new sentence typed at the end plays
    type("The popcorn was yummy. He took The cocoa was yummy. Icicles twinkled.");
    wait(PAUSE);
    expect(hook.result.current.act).toBe("see:1");
  });

  it("counts a first key as typing in the same pass, so his face can't change on it", () => {
    const states: string[] = [];
    const hook = renderHook(
      (p: Props) => {
        const moves = useScribblesCoach(p);
        states.push(moves.state);
        return moves;
      },
      { initialProps: { text: "", tellWord: null, typed: false, ideasOpen: false } as Props }
    );
    states.length = 0;
    hook.rerender({ text: "T", tellWord: null, typed: true, ideasOpen: false });
    expect(new Set(states)).toEqual(new Set(["typing"]));
  });
});
