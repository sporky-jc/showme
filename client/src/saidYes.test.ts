import { describe, expect, it } from "vitest";
import { YES_WORDS } from "../../backend/contract/api";
import { NEWEST_YES, YES } from "./saidYes";

// What each parent said yes to. A version that has shipped is never edited:
// My kids shows a parent the words they saw. New words are a new version,
// with a new test here beside the old ones.
describe("the words a parent says yes to", () => {
  it("has the words of every version the server knows, and shows the newest", () => {
    expect(Object.keys(YES)).toEqual([...YES_WORDS]);
    expect(NEWEST_YES).toBe(YES_WORDS.at(-1));
  });

  it("2026-12-26 stays as it was", () => {
    expect(YES["2026-12-26"]).toEqual({
      points: [
        "We keep the sentences your kids write, under a name the app picks, like Brave Otter. We don't ask for real names.",
        "Approved sentences show in the Gallery. Anyone can read them.",
        "People who help run Show ME and computer models may read the sentences, and may decide what goes in the Gallery. Some models run at other companies.",
        "Kids type their own words, so something private could slip in. No check catches everything.",
        "We keep your email, your Google account id and the day you said yes. We don't keep your name.",
        "You can remove a kid or delete your account any time. We start deleting after 7 days. A few things stay longer: Privacy says which.",
      ],
      tick: "I am the parent or guardian of the kids I add, and I say yes to the points above",
    });
  });
});
