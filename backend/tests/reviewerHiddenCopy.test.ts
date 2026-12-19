import { describe, expect, it, vi } from "vitest";
import { reviewSentence, type ReviewProvider, type SafetyCheck, type WelfareCheck } from "../reviewer/reviewer.js";
import { HIDDEN } from "../reviewer/rules.js";

// The older reviewer's hosted senders (Cloudflare, Groq) get the sentence
// with names and contact details hidden; a local one (a name starting
// "local") gets it whole (tasks/claude-hide-details-lowercase-plan.md, PR 2).
// Made-up names only. No real provider is called.

const COLD = "It is cold outside.";
const NAMED = "emma garcia and I made a snowman as tall as the fence.";
const HIDDEN_NAMED = `emma ${HIDDEN} and I made a snowman as tall as the fence.`;
const PLAIN = "My breath puffed out like a little cloud, and the crunchy grass snapped under my boots.";

const provider = (name: string): ReviewProvider & { review: ReturnType<typeof vi.fn> } => ({
  name,
  review: vi.fn(async () => ({ verdict: "approve", tip: "great" })),
});
const safetyCheck = (name: string): SafetyCheck & { check: ReturnType<typeof vi.fn> } => ({
  name,
  check: vi.fn(async () => "safe" as const),
});
const welfareCheck = (name: string): WelfareCheck & { check: ReturnType<typeof vi.fn> } => ({
  name,
  check: vi.fn(async () => ({ concern: "no" })),
});
const shownTo = (fn: ReturnType<typeof vi.fn>) => (fn.mock.calls[0]?.[0] as { show: string } | undefined)?.show;

describe("the older reviewer: what each sender is shown", () => {
  it("gives every hosted sender the hidden copy", async () => {
    const safety = safetyCheck("cloudflare:llama-guard");
    const welfare = welfareCheck("cloudflare-welfare:llama");
    const ai = provider("cloudflare:llama");
    const groq = provider("groq:llama");
    ai.review.mockRejectedValue(new Error("down"));

    await reviewSentence({ tell: COLD, show: NAMED }, [ai, groq], { safety, welfare });

    expect(shownTo(safety.check)).toBe(HIDDEN_NAMED);
    expect(shownTo(welfare.check)).toBe(HIDDEN_NAMED);
    expect(shownTo(ai.review)).toBe(HIDDEN_NAMED);
    expect(shownTo(groq.review)).toBe(HIDDEN_NAMED);
  });

  it("treats a sender as hosted unless its name says local", async () => {
    const ai = provider("some-new-service:model");
    await reviewSentence({ tell: COLD, show: NAMED }, [ai], { safety: safetyCheck("guard"), welfare: welfareCheck("welfare") });
    expect(shownTo(ai.review)).toBe(HIDDEN_NAMED);
  });

  it("gives a local sender the whole sentence", async () => {
    const safety = safetyCheck("local:guard");
    const welfare = welfareCheck("local-welfare:model");
    const ai = provider("local:model");

    await reviewSentence({ tell: COLD, show: NAMED }, [ai], { safety, welfare });

    expect(shownTo(safety.check)).toBe(NAMED);
    expect(shownTo(welfare.check)).toBe(NAMED);
    expect(shownTo(ai.review)).toBe(NAMED);
  });

  it("hides the name from the welfare check on the rude-words path too", async () => {
    const welfare = welfareCheck("cloudflare-welfare:llama");
    await reviewSentence({ tell: COLD, show: "emma garcia is so fat and stupid." }, [], { safety: safetyCheck("guard"), welfare });
    expect(shownTo(welfare.check)).toBe(`emma ${HIDDEN} is so fat and stupid.`);
  });

  it("hides the name from the welfare check on a put-down report too", async () => {
    const welfare = welfareCheck("cloudflare-welfare:llama");
    await reviewSentence({ tell: COLD, show: "emma garcia told me I was stupid." }, [], { safety: safetyCheck("guard"), welfare });
    expect(shownTo(welfare.check)).toBe(`emma ${HIDDEN} told me I was stupid.`);
  });

  it("sends a sentence with nothing to hide as it is, with the same verdict as before", async () => {
    const ai = provider("cloudflare:llama");
    const { suggestion } = await reviewSentence({ tell: COLD, show: PLAIN }, [ai], { safety: safetyCheck("guard"), welfare: welfareCheck("welfare") });
    expect(shownTo(ai.review)).toBe(PLAIN);
    expect(suggestion).toEqual({ verdict: "approve", tip: "great", reasons: ["ai"], decidedBy: "cloudflare:llama" });
  });

  it("still sends no held sentence to any sender", async () => {
    const ai = provider("cloudflare:llama");
    const { suggestion } = await reviewSentence({ tell: COLD, show: "My email is a@b.co and it is freezing." }, [ai], {
      safety: safetyCheck("guard"),
      welfare: welfareCheck("welfare"),
    });
    expect(suggestion).toEqual({ verdict: "unsure", tip: null, reasons: ["personal-details"], decidedBy: "rules" });
    expect(ai.review).not.toHaveBeenCalled();
  });
});
