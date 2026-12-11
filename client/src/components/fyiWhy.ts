import type { ScribblesSuggestion } from "../api/types";

// Why Scribbles wants the teacher to know, in his words. Only a serious
// concern needs the teacher to act; everything else is sent back with a
// tip, and this says why the teacher is told anyway.
export const fyiWhy = (suggestion: ScribblesSuggestion) => {
  const worried = suggestion.trail?.some((step) => step.said === "worried") ?? false;
  const tip = suggestion.tip?.id;
  // A child saying someone puts them down: the word check found it
  // (backend/reviewer/rules.ts), and the teacher always hears about it
  const putDown =
    suggestion.reasons.includes("put-down-report") ||
    (suggestion.trail?.some((step) => step.check === "words" && step.found?.includes("put-down-report")) ?? false);
  const PUT_DOWN = "It says someone puts them down, so you may want to look.";
  // Any worry at all, the safety model's too: then the worry line, not
  // the put-down one
  const anyWorry = suggestion.trail?.some((step) => step.said === "worried" || step.said === "unsafe" || step.said === "real") ?? false;
  if (suggestion.teacher === "worry") {
    if (tip === "privateDetails") {
      return worried ? "It shares something private, like an address, and a helper was worried about it." : "It shares something private, like an address.";
    }
    if (putDown && !anyWorry) return PUT_DOWN;
    if (tip === "kindWords") return "It may be unkind about someone.";
    if (suggestion.reasons.includes("talks-to-reviewer")) return "It may try to trick me.";
    return "One of my helpers was worried about it, but I couldn't check it in time.";
  }
  if (putDown) return PUT_DOWN;
  if (tip === "readAloud" && !worried) return "My helpers couldn't read it properly.";
  return worried ? "My helpers were worried at first, then agreed it's play or a story." : "My helpers didn't agree on it.";
};
