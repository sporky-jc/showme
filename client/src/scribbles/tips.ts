// What Scribbles says when a kid presses him for a tip (step 4 of the
// redesign, tasks/loving-volta-5jtch8-plan.md). Fixed lines only: nothing a
// student wrote is ever said back.

// Welcome: the first line is the one his bubble starts with
export const WELCOME_LINES = [
  "Tap Show and watch the words come alive!",
  "Telling says it. Showing helps you see it.",
  "Pick another example below and try again!",
] as const;

// Tips that fit any sentence. On Write a press shows only these: about
// seeing, hearing, places and strong words, never the body or feelings, so
// a press can't ask for more about something painful a kid wrote.
export const SHOW_TIPS = [
  "Pick one thing and zoom in on it.",
  "Where are you? Name one thing you can see there.",
  "What color or shape is it?",
  "Add a sound. What can you hear?",
  "Swap a plain word like “went” for a stronger one.",
] as const;
