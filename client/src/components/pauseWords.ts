// The words the Teacher page uses about a paused family's kids and
// sentences, written for none and one too.

// "A", "A and B", "A, B and C"
export const listed = (names: string[]) =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

// How many of a paused family's sentences wait out of sight
export const hiddenLine = (hidden: number) =>
  hidden === 0 ? "No sentences hidden." : hidden === 1 ? "1 sentence hidden." : `${hidden} sentences hidden.`;

// How many of those Scribbles held as worrying; nothing when none
export const checkInLine = (checkIn: number, hidden: number) =>
  checkIn === 0
    ? ""
    : hidden === 1
      ? "It is a “Check in”."
      : checkIn === 1
        ? "1 is a “Check in”."
        : `${checkIn} are “Check in”.`;
