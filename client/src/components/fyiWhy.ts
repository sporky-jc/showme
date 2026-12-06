import type { ScribblesSuggestion } from "../api/types";

// Why Scribbles wants the teacher to know, in his words. Only a serious
// concern needs the teacher to act; everything else is sent back with a
// tip, and this says why the teacher is told anyway.
export const fyiWhy = (suggestion: ScribblesSuggestion) => {
  const worried = suggestion.trail?.some((step) => step.said === "worried") ?? false;
  const tip = suggestion.tip?.id;
  if (suggestion.teacher === "worry") {
    if (tip === "privateDetails") {
      return worried ? "It shares something private, like an address, and a helper was worried about it." : "It shares something private, like an address.";
    }
    if (tip === "kindWords") return "It may be unkind about someone.";
    if (suggestion.reasons.includes("talks-to-reviewer")) return "It may try to trick me.";
    return "One of my helpers was worried about it, but I couldn't check it in time.";
  }
  if (tip === "readAloud" && !worried) return "My helpers couldn't read it properly.";
  return worried ? "My helpers were worried at first, then agreed it's play or a story." : "My helpers didn't agree on it.";
};
