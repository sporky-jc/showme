import { describe, expect, it, vi } from "vitest";

// If our own check still finds a detail after hiding, the older reviewer
// sends nothing to a hosted sender and gives today's "no-safety-check" hold,
// with no worry flagged (tasks/claude-hide-details-lowercase-plan.md, PR 2).
// The check is stubbed so the test doesn't depend on which words slip past.
vi.mock("../reviewer/rules.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../reviewer/rules.js")>();
  return { ...real, hasNameDetails: (text: string) => text.includes("snowman") };
});

const { reviewSentence } = await import("../reviewer/reviewer.js");

const COLD = "It is cold outside.";
const SHOW = "We built a snowman as tall as the fence, and my fingers went numb.";
const HELD = { verdict: "unsure", tip: null, reasons: ["no-safety-check"], decidedBy: "none" };

const ai = (name: string) => ({ name, review: vi.fn(async () => ({ verdict: "approve" as const, tip: "great" })) });
const guard = (name: string) => ({ name, check: vi.fn(async () => "safe" as const) });
const welfare = (name: string) => ({ name, check: vi.fn(async () => ({ concern: "no" as const })) });

describe("the older reviewer when a detail is still there after hiding", () => {
  it("asks no hosted sender and gives the no-safety-check hold", async () => {
    const p = ai("cloudflare:llama");
    const s = guard("cloudflare:llama-guard");
    const w = welfare("cloudflare-welfare:llama");
    const { suggestion, attempts } = await reviewSentence({ tell: COLD, show: SHOW }, [p], { safety: s, welfare: w });
    expect(suggestion).toEqual(HELD);
    expect(suggestion.reasons).not.toContain("worrying");
    expect(attempts).toEqual([]);
    expect(p.review).not.toHaveBeenCalled();
    expect(s.check).not.toHaveBeenCalled();
    expect(w.check).not.toHaveBeenCalled();
  });

  it("still asks when every sender is local, since nothing leaves", async () => {
    const p = ai("local:model");
    const { suggestion } = await reviewSentence({ tell: COLD, show: SHOW }, [p], {
      safety: guard("local:guard"),
      welfare: welfare("local-welfare:model"),
    });
    expect(p.review).toHaveBeenCalled();
    expect(suggestion.verdict).toBe("approve");
  });

  it("holds a rude sentence instead of sending it to a hosted welfare check", async () => {
    const w = welfare("cloudflare-welfare:llama");
    const { suggestion } = await reviewSentence({ tell: COLD, show: "emma garcia is so fat and stupid, like a snowman." }, [], {
      safety: guard("guard"),
      welfare: w,
    });
    expect(suggestion).toEqual({ ...HELD, reasons: ["no-safety-check", "unkind", "names-someone"] });
    expect(w.check).not.toHaveBeenCalled();
  });

  it("keeps a put-down report's reason for the teacher when it's held", async () => {
    const w = welfare("cloudflare-welfare:llama");
    const { suggestion } = await reviewSentence({ tell: COLD, show: "She told me I was stupid by the snowman." }, [], {
      safety: guard("guard"),
      welfare: w,
    });
    expect(suggestion).toEqual({ ...HELD, reasons: ["no-safety-check", "put-down-report"] });
    expect(w.check).not.toHaveBeenCalled();
  });

  it("sends a kind-words redo back when only the providers are hosted", async () => {
    const p = ai("cloudflare:llama");
    const s = guard("local:guard");
    const { suggestion } = await reviewSentence({ tell: COLD, show: "That snowman is stupid." }, [p], {
      safety: s,
      welfare: welfare("local-welfare:model"),
    });
    expect(suggestion).toMatchObject({ verdict: "redo", tip: "kindWords" });
    expect(s.check).toHaveBeenCalled();
    expect(p.review).not.toHaveBeenCalled();
  });

  it("still gives the teacher the spelling it found when it's held", async () => {
    const { suggestion } = await reviewSentence({ tell: COLD, show: "We built a snowman and my fingres went numb." }, [ai("cloudflare:llama")], {
      safety: guard("guard"),
      welfare: welfare("welfare"),
    });
    expect(suggestion).toMatchObject({ verdict: "unsure", reasons: ["no-safety-check"], misspelled: expect.arrayContaining(["fingres"]) });
  });
});
