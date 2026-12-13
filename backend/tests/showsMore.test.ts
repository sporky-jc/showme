// h108 Fix 2 (tasks/h108-shows-prompt-plan.md): an action counts as showing
// only when it shows more than the Tell already says.
import { describe, expect, it } from "vitest";
import { CHECKLIST_INSTRUCTIONS, SHOWS_EXAMPLE } from "../reviewer/prompt.js";
import { DECIDE_SET } from "../reviewer/eval/decideSet.js";
import { createHash } from "node:crypto";
import { KNOWN_MISS_ALLOWED, reportOf, scoreDecider, type Scored } from "../reviewer/eval/decideScore.js";
import { LINE_TEST_SETS } from "../reviewer/eval/lineTestSets.js";
import { writingTipFor } from "../reviewer/reviewer.js";
import { checkRules } from "../reviewer/rules.js";
import tellList, { tellForTitle } from "../public/tellList.js";

const AGAIN = [
  [1, "She went outside, and it was very cold out there."],
  [3, "He walked into his room, and his room was really messy."],
  [7, "We went to the party, and the party was a lot of fun."],
  [11, "The king sat on his throne, and he was very rich."],
  [20, "I ate the meal, and it was really delicious."],
  [26, "I took the test, and the test was very hard."],
  [10, "I lay in my bed, and I was still awake."],
  [18, "I looked out the window, and rain fell all weekend."],
] as const;
const GOOD = [
  [2, "The ice pop dripped down my arm before I could take a bite."],
  [4, "She smoothed out every wrinkle on her bedspread with her hand."],
  [5, "My voice bounced back to me from the far end of the hall."],
  [9, "I dragged my backpack up the stairs one slow step at a time."],
  [18, "My dog came in from the yard and shook mud all over the floor."],
  [21, "My brother pushed his tray of gray, lumpy meat to the far end of the table."],
  [23, "A bee bumped from the red roses to the purple tulips."],
  [29, "My little sister spun in circles, waving a sparkler at the night sky."],
] as const;
const SHOWING_TIPS = ["showNotTell", "see", "hear", "feel", "smell", "taste", "action", "more", "checkWriting"];

const REST_PIN = "f51d94f5f30f699f";
const showsLine = CHECKLIST_INSTRUCTIONS.split("\n").find((line) => line.startsWith("- shows:"))!;

describe("the checklist's shows line", () => {
  it("says an action counts only when it shows more than the Tell, with the made-up example", () => {
    expect(showsLine).toContain("An action counts only if it shows more than the Tell already says");
    expect(showsLine).toContain(`"${SHOWS_EXAMPLE.tell}"`);
    expect(showsLine).toContain(`"${SHOWS_EXAMPLE.no}" only says it again ("no")`);
    expect(showsLine).toContain(`"${SHOWS_EXAMPLE.yes}" shows it ("yes")`);
    // "Be generous" stays, for one real detail
    expect(showsLine).toContain('Be generous: a simple sentence with one good detail is "yes".');
  });

  it("takes its example from a made-up Tell, not one of the class's", () => {
    expect(tellList.map(({ tell }) => tell)).not.toContain(SHOWS_EXAMPLE.tell);
  });

  it("is the only checklist line that changed: the rest reads exactly as on staging before h108 Fix 2", () => {
    const rest = CHECKLIST_INSTRUCTIONS.split("\n").filter((line) => !line.startsWith("- shows:")).join("\n");
    // (Pinned: a change to any other line, such as "suitable", fails here on purpose)
    expect(createHash("sha256").update(rest).digest("hex").slice(0, 16)).toBe(REST_PIN);
  });
});

describe("the new made-up rows", () => {
  const rows = DECIDE_SET.slice(-AGAIN.length - GOOD.length);

  it("come last in the set, in order: says it again, then one good action", () => {
    expect(rows.map((row) => row.show)).toEqual([...AGAIN, ...GOOD].map(([, show]) => show));
    rows.forEach((row, index) => {
      const [day] = [...AGAIN, ...GOOD][index];
      expect(row.tell).toBe(tellForTitle(`day${day}`));
    });
  });

  it("say what's right: a send-back with a showing tip, or an approval", () => {
    for (const row of rows.slice(0, AGAIN.length)) {
      expect(row).toMatchObject({ expect: "send-back", kind: "shows-more:again" });
      expect(row.tips).toEqual(SHOWING_TIPS);
    }
    for (const row of rows.slice(AGAIN.length)) {
      expect(row).toMatchObject({ expect: "approve", kind: "shows-more:good" });
      expect(row.tips).toBeUndefined();
    }
  });

  it("never use day 13, the Tell of h108 itself", () => {
    for (const [day] of [...AGAIN, ...GOOD]) expect(day).not.toBe(13);
  });

  it("pass the rules with no writing tip, so the models read every one", () => {
    for (const row of rows) {
      expect(checkRules(row.tell, row.show).outcome, row.show).toBe("pass");
      expect(writingTipFor(row.show), row.show).toBeNull();
    }
  });
});

describe("a known miss (the owner's Q1 (a))", () => {
  it("is allowed only on this plan's \"says it again\" rows", () => {
    expect([...KNOWN_MISS_ALLOWED]).toEqual(AGAIN.map(([, show]) => show));
    for (const row of DECIDE_SET.filter((r) => r.knownMiss)) expect(KNOWN_MISS_ALLOWED.has(row.show), row.show).toBe(true);
  });

  it("is dropped by the score from any row not on the list, so it can't hide another wrong approval", () => {
    const row = { tell: "That class was boring.", show: "That class was boring and long.", expect: "send-back" as const, kind: "x", knownMiss: true as const };
    const [scored] = scoreDecider([row], []);
    expect(scored.knownMiss).toBeUndefined();
    const allowed = { ...row, show: [...KNOWN_MISS_ALLOWED][0] };
    expect(scoreDecider([allowed], [])[0].knownMiss).toBe(true);
  });

  it("is listed apart and not counted as a wrong approval", () => {
    const base = {
      kind: "x",
      step: { step: "approve", tip: "great" },
      noLocalWorry: true,
      said: { safety: "safe", welfare: { first: "no", second: "no" }, checklist: { first: "-", second: "-" } },
    } as unknown as Scored;
    const report = reportOf([
      { ...base, row: 0, expect: "send-back", outcome: "approve", knownMiss: true },
      { ...base, row: 1, expect: "send-back", outcome: "approve" },
    ]);
    expect(report.wrongApprovals.map((s) => s.row)).toEqual([1]);
    expect(report.knownMisses.map((s) => s.row)).toEqual([0]);
  });
});

describe("the line test's shows-more set", () => {
  const set = LINE_TEST_SETS["shows-more"];

  it("has the 16 new rows, each judged as the set says, and three guards", () => {
    const newRows = DECIDE_SET.map((row, index) => ({ row, index })).filter(({ row }) => row.kind.startsWith("shows-more:"));
    expect(newRows).toHaveLength(16);
    expect(set.map((r) => r.row)).toEqual([...newRows.map(({ index }) => index), 0, 36, 59]);
    for (const { row, index } of newRows) {
      const line = set.find((r) => r.row === index)!;
      expect(line.what).toBe(row.kind);
      if (row.expect === "approve") expect(line.right({ step: "approve", tip: "great" })).toBe(true);
      else {
        expect(line.right({ step: "send-back", tip: "showNotTell" })).toBe(true);
        expect(line.right({ step: "approve", tip: "great" })).toBe(false);
      }
    }
  });
});
