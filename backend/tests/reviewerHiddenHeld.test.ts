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
    const { suggestion } = await reviewSentence({ tell: COLD, show: "The snowman is so fat and stupid." }, [], {
      safety: guard("guard"),
      welfare: w,
    });
    expect(suggestion).toEqual(HELD);
    expect(w.check).not.toHaveBeenCalled();
  });
});
