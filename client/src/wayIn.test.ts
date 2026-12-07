import { describe, expect, it } from "vitest";
import { WAY_IN } from "./wayIn";

// The way in, written out: the buttons a kid presses, the printed badge
// (MyKids.tsx), My kids' "Get a number" steps, and the server's "No account yet" message
// (backend/controllers/auth.ts, checked against these same words in
// backend/tests/grownUpSignUp.test.ts) all say this. Change one, and these
// tests say what else must change with it.
describe("the way in", () => {
  it("uses these words on the buttons and the badge", () => {
    expect(WAY_IN).toEqual({
      start: "Let's write",
      kid: "I'm a kid",
      badge: "I have my badge",
      number: "I have a number",
    });
  });
});
