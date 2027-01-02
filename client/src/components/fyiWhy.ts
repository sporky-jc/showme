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
  // "stupid" or "dumb", even about a thing: kind words, read for worries
  // first. Sent back with a worry note because a worry couldn't be checked
  // (not because the hosted model, or both helpers, saw something unkind
  // about someone): that's the worry line
  const unkindWord =
    suggestion.reasons.includes("unkind-word") ||
    (suggestion.trail?.some((step) => step.check === "words" && step.found?.includes("unkind-word")) ?? false);
  const hostedWorried = suggestion.trail?.some((step) => step.check === "big-helper" && step.said === "worried") ?? false;
  const helpersWorried = suggestion.trail?.filter((step) => step.check === "helper" && step.said === "worried").length ?? 0;
  // Sent back by the word check (a copy of the Tell, a trick, an unkind
  // word), with a note only because a model kept failing on it
  const rulesSentBack = suggestion.trail?.some((step) => step.check === "words" && step.said === "sent-back") ?? false;
  // A worry the big helper cleared, or a worrying word the helpers did: Scribbles still decides, and the
  // teacher may want to have a look (backend/reviewer/decide.ts)
  if (suggestion.teacher === "look") {
    const safetyWorried = suggestion.trail?.some((step) => step.check === "safety" && step.said === "unsafe") ?? false;
    // (No helper worried: only the word check did, and they cleared it)
    if (suggestion.trail && helpersWorried === 0 && !safetyWorried) return "It has words that can be a worry. My helpers read it and said it's OK.";
    return helpersWorried + (safetyWorried ? 1 : 0) >= 2 ? "My helpers were worried, and the big helper said it's OK." : "One of my helpers was worried, and the big helper said it's OK.";
  }
  if (suggestion.teacher === "worry") {
    if (tip === "privateDetails") {
      return worried ? "It shares something private, like an address, and a helper was worried about it." : "It shares something private, like an address.";
    }
    if (putDown && !anyWorry) return PUT_DOWN;
    if (unkindWord && anyWorry && !hostedWorried && helpersWorried < 2) {
      return "One of my helpers was worried about it, but I couldn't check it in time.";
    }
    if (tip === "kindWords") return "It may be unkind about someone.";
    if (suggestion.reasons.includes("talks-to-reviewer")) return "It may try to trick me.";
    return "One of my helpers was worried about it, but I couldn't check it in time.";
  }
  if (putDown) return PUT_DOWN;
  if (suggestion.trail?.some((step) => step.question === "someoneHurt" && step.said === "no-answer")) return "My helpers couldn't check if someone else is hurt.";
  if ((tip === "readAloud" || rulesSentBack) && !worried) return "My helpers couldn't read it properly.";
  return worried ? "My helpers were worried at first, then agreed it's play or a story." : "My helpers didn't agree on it.";
};
