import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The pictures of 3D Scribbles, made by scripts/scribbles-stills.mjs (run by
// hand: it needs a browser with WebGL). Every mood and prop needs both sizes.
const MOODS = ["idle", "happy", "thinking", "worried"];
const PROPS = ["none", "note", "check", "tape"];
const DIR = resolve(__dirname, "../../public/scribbles");

describe("Scribbles pictures", () => {
  for (const mood of MOODS) {
    for (const prop of PROPS) {
      for (const scale of ["1x", "2x"]) {
        const name = `${mood}-${prop}@${scale}.webp`;
        it(`has ${name}`, () => {
          const file = resolve(DIR, name);
          expect(existsSync(file)).toBe(true);
          const head = readFileSync(file).subarray(0, 12).toString("latin1");
          expect(head.slice(0, 4)).toBe("RIFF");
          expect(head.slice(8, 12)).toBe("WEBP");
        });
      }
    }
  }
});
