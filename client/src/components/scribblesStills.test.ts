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
          const bytes = readFileSync(file);
          const head = bytes.subarray(0, 16).toString("latin1");
          expect(head.slice(0, 4)).toBe("RIFF");
          expect(head.slice(8, 12)).toBe("WEBP");
          // A see-through WebP starts with a VP8X block, which holds the size
          expect(head.slice(12, 16)).toBe("VP8X");
          const width = bytes.readUIntLE(24, 3) + 1;
          const height = bytes.readUIntLE(27, 3) + 1;
          const k = scale === "2x" ? 2 : 1;
          expect([width, height]).toEqual([210 * k, 273 * k]);
        });
      }
    }
  }
});
