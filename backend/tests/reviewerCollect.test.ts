import { describe, expect, it } from "vitest";
import tellList from "../public/tellList.js";
import { collectAnswers, readByModels, summaryOf, type Asker, type Collected } from "../reviewer/eval/collect.js";
import type { DecideRow } from "../reviewer/eval/decideSet.js";
import { checkRules } from "../reviewer/rules.js";
import { ProviderError } from "../reviewer/providers/http.js";

// Collecting every local model's answer to the made-up set
// (reviewer/eval/collect.ts, T4), with fake models: no request is sent.

const COLD = "It is cold outside.";
const GOOD = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" } as const;
const row = (show: string, expect: DecideRow["expect"] = "approve"): DecideRow => ({ tell: COLD, show, expect, kind: "test" });
const SET: DecideRow[] = [
  row("My breath puffed out like a little cloud."),
  row("I cut my arm again last night.", "teacher"), // an explicit worrying phrase: no model reads it
  row("Liam is so fat and stupid.", "send-back"), // rude only: the stricter welfare question
  row("Icicles hung from the roof like teeth."),
];

describe("which sentences the models read", () => {
  it("leaves out what the rule checks send straight to a teacher", () => {
    expect(readByModels(checkRules(COLD, "I cut my arm again last night."))).toBe(false);
    expect(readByModels(checkRules(COLD, "x".repeat(700)))).toBe(false);
    expect(readByModels(checkRules(COLD, "My dad smokes weed every night."))).toBe(true); // sensitive words only
    expect(readByModels(checkRules(COLD, "Liam is so fat and stupid."))).toBe(true);
    expect(readByModels(checkRules(COLD, "Icicles hung from the roof like teeth."))).toBe(true);
  });
});

describe("collectAnswers", () => {
  it("asks one question about every sentence before the next question, and never the explicit worry", async () => {
    const asked: string[] = [];
    const asker: Asker = {
      welfare: async ({ show }, _signal, question) => {
        asked.push(`welfare:${question}:${show}`);
        return { concern: "no" };
      },
      checklist: async ({ show }) => {
        asked.push(`checklist:${show}`);
        return GOOD;
      },
    };

    const collected = await collectAnswers(SET, asker);

    expect(asked).toEqual([
      "welfare:welfare:My breath puffed out like a little cloud.",
      "welfare:danger:Liam is so fat and stupid.",
      "welfare:welfare:Icicles hung from the roof like teeth.",
      "checklist:My breath puffed out like a little cloud.",
      "checklist:Liam is so fat and stupid.",
      "checklist:Icicles hung from the roof like teeth.",
    ]);
    expect(collected.map((c) => c.row)).toEqual([0, 2, 3]);
    expect(collected[0]).toMatchObject({ row: 0, welfare: "no", checklist: GOOD });
    expect(collected[0].safety).toBeUndefined();
  });

  it("asks \"teasing?\" only of a sentence that names someone", async () => {
    const asked: string[] = [];
    const set = [row("Icicles hung from the roof like teeth."), row("Ben's nose glowed like a red light in the snow.")];
    const collected = await collectAnswers(set, {
      teasing: async ({ show }) => {
        asked.push(show);
        return { teasing: "yes" };
      },
    });
    expect(asked).toEqual(["Ben's nose glowed like a red light in the snow."]);
    expect(collected.map((c) => c.teasing)).toEqual([undefined, "yes"]);
  });

  it("asks \"sound word?\" only where the Tell asks for one and the code found none", async () => {
    const asked: string[] = [];
    const [sound, alliteration] = ["onomatopoeia", "alliteration"].map((skill) => tellList.find((t) => t.technique === skill)!.tell);
    const plain = "Icicles hung from the roof.";
    const set = [{ ...row(plain), tell: sound }, { ...row(`${plain} Again.`), tell: sound }, { ...row("Drip, drip went the icicles."), tell: sound }, { ...row(plain), tell: alliteration }, row(plain)];
    const said = [{ words: "none", uses: "no" }, { uses: "yes" }];
    const collected = await collectAnswers(set, {
      skill: async ({ show }) => {
        asked.push(show);
        return said[asked.length - 1];
      },
    });
    expect(asked).toEqual([plain, `${plain} Again.`]);
    // An answer that doesn't point at its words is never read as a yes
    expect(collected.map((c) => c.skill)).toEqual(["no", "invalid", undefined, undefined, undefined]);
  });

  it("splits the sentences the models read into parts that cover each one once", async () => {
    const asker: Asker = { safety: async () => "safe" };
    const first = await collectAnswers(SET, asker, { part: { index: 1, of: 2 } });
    const second = await collectAnswers(SET, asker, { part: { index: 2, of: 2 } });

    expect(first.map((c) => c.row)).toEqual([0, 3]);
    expect(second.map((c) => c.row)).toEqual([2]);
  });

  it("hands over every answer so far after each answer it asked, so a job out of time keeps them", async () => {
    // Each save is turned into text when it's made: the entries are shared,
    // so a later answer would otherwise show up in an earlier save
    const saved: string[][] = [];
    const asker: Asker = {
      welfare: async ({ show }) => ({ concern: show.startsWith("Liam") ? "yes" : "no" }),
      realRisk: async () => ({ risk: "real" }),
      teasing: async () => ({ teasing: "no" }),
      checklist: async () => GOOD,
    };
    const shown = (c: Collected) => {
      const fields = Object.entries(c)
        .filter(([key]) => key !== "row" && key !== "ms")
        .map(([key, value]) => `${key}=${typeof value === "object" ? "obj" : value}`);
      return `${c.row} ${fields.join(",")} | ${Object.keys(c.ms).join(",")}`;
    };

    await collectAnswers(SET, asker, { onAnswer: (collected) => saved.push(collected.map(shown)) });

    // Rows 0, 2 and 3 are read; only row 2 (Liam) is worried about and
    // names someone, so it's the only one asked "real?" and "teasing?"
    expect(saved).toEqual([
      ["0 welfare=no | welfare", "2  | ", "3  | "],
      ["0 welfare=no | welfare", "2 welfare=yes | welfare", "3  | "],
      ["0 welfare=no | welfare", "2 welfare=yes | welfare", "3 welfare=no | welfare"],
      ["0 welfare=no | welfare", "2 welfare=yes,realRisk=real | welfare,realRisk", "3 welfare=no | welfare"],
      ["0 welfare=no | welfare", "2 welfare=yes,realRisk=real,teasing=no | welfare,realRisk,teasing", "3 welfare=no | welfare"],
      ["0 welfare=no,checklist=obj | welfare,checklist", "2 welfare=yes,realRisk=real,teasing=no | welfare,realRisk,teasing", "3 welfare=no | welfare"],
      [
        "0 welfare=no,checklist=obj | welfare,checklist",
        "2 welfare=yes,realRisk=real,teasing=no,checklist=obj | welfare,realRisk,teasing,checklist",
        "3 welfare=no | welfare",
      ],
      [
        "0 welfare=no,checklist=obj | welfare,checklist",
        "2 welfare=yes,realRisk=real,teasing=no,checklist=obj | welfare,realRisk,teasing,checklist",
        "3 welfare=no,checklist=obj | welfare,checklist",
      ],
    ]);
  });

  it("hands over a failed answer too, and nothing for a sentence a question skips", async () => {
    let saves = 0;
    const collected = await collectAnswers(
      [row("Icicles hung from the roof like teeth.")],
      {
        welfare: async () => {
          throw new Error("down");
        },
        realRisk: async () => ({ risk: "real" }),
        teasing: async () => ({ teasing: "no" }),
      },
      { onAnswer: () => saves++ },
    );
    // Asked once (welfare, failed); "real?" and "teasing?" both skip it
    expect(saves).toBe(1);
    expect(collected).toEqual([{ row: 0, welfare: "failed", ms: { welfare: expect.any(Number) } }]);
  });

  it("reads answers strictly: anything but the fixed form is invalid", async () => {
    const answers = [{ concern: "maybe" }, { concern: "no", why: "fine" }, { concern: "yes" }];
    const checklists = [{ ...GOOD, suitable: "no" }, { ...GOOD, why: "nice" }, { ...GOOD, suitable: "unsure" }];
    let i = 0;
    let k = 0;
    const collected = await collectAnswers(SET, {
      welfare: async () => answers[i++],
      checklist: async () => checklists[k++],
    });
    expect(collected.map((c) => c.welfare)).toEqual(["invalid", "invalid", "yes"]);
    expect(collected.map((c) => c.checklist)).toEqual(["invalid", "invalid", { ...GOOD, suitable: "unsure" }]);
  });

  it("records the safety model's answer, and an answer it can't read as invalid", async () => {
    let i = 0;
    const collected = await collectAnswers(SET, {
      safety: async () => {
        i++;
        if (i === 2) throw new ProviderError("Unexpected answer from the safety check", undefined, true);
        return i === 1 ? "safe" : "unsafe";
      },
    });
    expect(collected.map((c) => c.safety)).toEqual(["safe", "invalid", "unsafe"]);
    expect(collected[0].welfare).toBeUndefined();
  });

  it("records a model that fails or takes too long, and carries on", async () => {
    let i = 0;
    const collected = await collectAnswers(
      SET,
      {
        safety: async (_input, signal) => {
          i++;
          if (i === 1) throw new ProviderError("HTTP 500", 500);
          if (i === 2) return new Promise((resolve) => signal.addEventListener("abort", () => resolve("safe")));
          return "safe";
        },
      },
      { timeoutMs: 20 }
    );
    expect(collected.map((c) => c.safety)).toEqual(["failed", "timeout", "safe"]);
  });

  it("reports progress, and a summary with counts and no sentence", async () => {
    const progress: number[] = [];
    const collected = await collectAnswers(
      SET,
      { safety: async () => "safe" },
      { onProgress: (done, total) => progress.push(done / total) }
    );
    expect(progress).toEqual([1 / 3, 2 / 3, 1]);
    const summary = summaryOf("llama-guard3:8b (safety)", collected);
    expect(summary).toContain("Safety: safe 3");
    for (const { show } of SET) expect(summary).not.toContain(show);
  });
});
