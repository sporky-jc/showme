import { describe, expect, it } from "vitest";
import { ABOUT_LINES, FRAME_LINES, GALLERY_LINES, SHOW_TIPS, WELCOME_LINES } from "./tips";

describe("Scribbles' tips", () => {
  it("never ask about the body or feelings", () => {
    // A press on Write shows one of these under any sentence, even a
    // painful one, so none may ask for more about hurt or feelings
    const BODY_OR_FEELINGS =
      /\b(feel|feels|felt|feeling|body|skin|hurt|pain|heart|cry|tears?|sad|scared|afraid|angry|mad|blood|bone|breath|stomach|sick|touch|taste|smell)/i;
    for (const tip of [...SHOW_TIPS, ...GALLERY_LINES, ...ABOUT_LINES, ...FRAME_LINES]) {
      expect(tip).not.toMatch(BODY_OR_FEELINGS);
    }
  });

  it("are short, one or two sentences each", () => {
    for (const line of [...SHOW_TIPS, ...WELCOME_LINES, ...GALLERY_LINES, ...ABOUT_LINES, ...FRAME_LINES]) {
      expect(line.split(/\s+/).length).toBeLessThanOrEqual(12);
      expect(line.length).toBeGreaterThan(0);
    }
  });
});
