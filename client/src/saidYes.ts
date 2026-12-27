import type { YesWords } from "./api/types";

// What a parent reads and says yes to when they sign up
// (spec/SPEC-family-sign-up.md). The server saves the day and the version.
//
// Never edit a version that has shipped: My kids shows each parent the words
// they saw. To change them, add a version here and to YES_WORDS in the
// contract, and deploy the server first: it must know a version before the
// page sends it. (If the page comes first, sign-up is refused for a moment.)
export const YES: Record<YesWords, { points: string[]; tick: string }> = {
  "2026-12-26": {
    points: [
      "We keep the sentences your kids write, under a name the app picks, like Brave Otter. We don't ask for real names.",
      "Approved sentences show in the Gallery. Anyone can read them.",
      "People who help run Show ME and computer models may read the sentences, and may decide what goes in the Gallery. Some models run at other companies.",
      "Kids type their own words, so something private could slip in. No check catches everything.",
      "We keep your email, your Google account id and the day you said yes. We don't keep your name.",
      "You can remove a kid or delete your account any time. We start deleting after 7 days. A few things stay longer: Privacy says which.",
    ],
    tick: "I am the parent or guardian of the kids I add, and I say yes to the points above",
  },
};
export const NEWEST_YES: YesWords = "2026-12-26";
