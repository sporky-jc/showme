// The buttons that lead a kid in, in the words the pop-up shows them. The
// home page's button, the pop-up (pages/Login.tsx) and the printed badge
// (pages/MyKids.tsx) all use these, so a badge always names the buttons a
// kid will see. The server's "No account yet" message says them too
// (backend/controllers/auth.ts); wayIn.test.ts says what to change with them.
export const WAY_IN = {
  // The home page's button, for kids and grown-ups alike
  start: "Let's write",
  // The pop-up's first step, "Who's here?"
  kid: "I'm a kid",
  // A kid's way in with the paper their grown-up printed
  badge: "I have my badge",
  // A kid's way in with the number their grown-up got on My kids
  number: "I have a number",
} as const;
