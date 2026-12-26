import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// With a phone's text at 150% to 200%, no page may scroll sideways at 320px.
// jsdom has no layout, so this only checks the rules that do it are in
// paper.css (not that nothing later overrides them); the real check is in a
// browser (tasks/large-text-tab-plan.md).
const file = ["src/theme/paper.css", "client/src/theme/paper.css"]
  .map((p) => resolve(p))
  .find(existsSync);
const css = (file ? readFileSync(file, "utf8") : "").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

// Every block whose selector list names `selector`, with its media query
const blocks = (selector: string) => {
  const found: { media: string; body: string }[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    const head = m[1].trim();
    const selectors = head.split(",").map((s) => s.trim().replace(/\s+/g, " "));
    if (!selectors.includes(selector)) continue;
    const before = css.slice(0, m.index);
    const open = before.lastIndexOf("@media");
    const media =
      open >= 0 &&
      before.slice(open).split("{").length -
        before.slice(open).split("}").length >
        0
        ? before.slice(open, before.indexOf("{", open)).trim()
        : "";
    found.push({ media, body: m[2] });
  }
  return found;
};
const has = (selector: string, declaration: string, media = "") => {
  const want = declaration.replace(/\s+/g, " ").trim();
  return blocks(selector).some(
    (b) =>
      b.media === media &&
      b.body.split(";").some((d) => d.replace(/\s+/g, " ").trim() === want),
  );
};

describe("big text on a 320px phone", () => {
  it("moves the Tell's picture above it when they don't fit side by side", () => {
    expect(has(".paper-write__about", "flex-wrap: wrap")).toBe(true);
    expect(has(".paper-write__about .paper-write__tell", "flex: 1 1 min-content")).toBe(true);
    expect(has(".paper-write__sentence", "overflow-wrap: break-word")).toBe(true);
    // "This Tell asks for personification"
    expect(has(".paper-write__ask", "overflow-wrap: anywhere")).toBe(true);
  });

  it("lets the Films cards get narrower than their longest word", () => {
    expect(
      has(".paper-films__list", "grid-template-columns: minmax(0, 1fr)"),
    ).toBe(true);
    expect(
      has(
        ".paper-films__list",
        "grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)",
        "@media (min-width: 768px)",
      ),
    ).toBe(true);
    expect(has(".paper-films__card h2", "overflow-wrap: anywhere")).toBe(true);
    // A title too long for its line breaks with a hyphen, where the
    // browser knows how (tasks/films-today-tab-plan.md); older iPads need
    // the prefix
    expect(has(".paper-films__card h2", "hyphens: auto")).toBe(true);
    expect(has(".paper-films__card h2", "-webkit-hyphens: auto")).toBe(true);
    expect(has(".paper-films__about", "overflow-wrap: anywhere")).toBe(true);
  });

  it("wraps the rows that ran off: Today, My sentences, the Gallery's toggle", () => {
    for (const row of [
      ".paper-today__mine-top",
      ".paper-toggle",
      ".paper-mine__head",
      ".paper-today__films",
      ".paper-welcome__controls",
    ]) {
      expect(has(row, "flex-wrap: wrap"), row).toBe(true);
    }
    // ...but only once a box is down to 5rem, so normal text doesn't move
    expect(has(".paper-mine__head .paper-note__status", "flex: 1 1 5rem")).toBe(
      true,
    );
    expect(has(".paper-today__films > div", "flex: 1 1 5rem")).toBe(true);
    expect(has(".paper-mine__actions", "flex: 0 1 auto")).toBe(true);
    expect(has(".paper-mine__actions", "max-width: 100%")).toBe(true);
    expect(has(".paper-today__films .paper-btn", "max-width: 100%")).toBe(true);
  });

  it("keeps the tilted card's shadow from widening Home", () => {
    expect(has(".contenthome", "overflow-x: clip")).toBe(true);
  });

  it("lets a page's message and the family code wrap", () => {
    expect(has(".page-message", "min-width: 0")).toBe(true);
    expect(has(".page-message", "overflow-wrap: anywhere")).toBe(true);
    expect(has(".paper-kids__code", "display: inline-block")).toBe(true);
    expect(has(".paper-kids__code", "white-space: normal")).toBe(true);
  });

  it("stops the biggest headings growing past the phone, and breaks a word as a last resort", () => {
    expect(
      has(
        ".paper-about__title",
        "font-size: min(clamp(2.4rem, 5.5vw, 4rem), calc(0.5rem + 11vw))",
      ),
    ).toBe(true);
    expect(
      has(
        ".paper-mine__top h1",
        "font-size: min(clamp(1.9rem, 4vw, 2.25rem), calc(0.5rem + 11vw))",
      ),
    ).toBe(true);
    for (const h of [
      ".paper-about__title",
      ".paper-mine__top h1",
      ".paper-films h1",
    ]) {
      expect(has(h, "overflow-wrap: anywhere"), h).toBe(true);
    }
  });

  // tasks/big-text-fixes-3-plan.md
  it("makes a film's picture grow when its words don't fit, but not in the big view", () => {
    const set = ".paper-film-set:not(.paper-film-set--big)";
    expect(has(`${set} .paper-film`, "display: grid")).toBe(true);
    expect(has(`${set} .paper-film`, "aspect-ratio: auto")).toBe(true);
    expect(has(`${set} .paper-film > *`, "grid-area: 1 / 1")).toBe(true);
    expect(has(`${set} .paper-film__video`, "aspect-ratio: 16 / 9")).toBe(true);
    expect(has(`${set} .paper-film__start`, "position: relative")).toBe(true);
    expect(has(`${set} .paper-film__label`, "position: relative")).toBe(true);
  });

  it("moves Write's \"sent\" words under Scribbles when they don't fit beside him", () => {
    expect(has(".paper-write__checking", "flex-wrap: wrap")).toBe(true);
    expect(has(".paper-write__checking > div", "flex: 1 1 9rem")).toBe(true);
    expect(has(".paper-write__checking > div", "min-width: 0")).toBe(true);
    expect(
      has(
        ".paper-write__checking h1",
        "font-size: min(clamp(1.9rem, 5vw, 2.6rem), calc(0.5rem + 11vw))",
      ),
    ).toBe(true);
    expect(has(".paper-write__checking h1", "overflow-wrap: anywhere")).toBe(
      true,
    );
  });
});

// On a phone, Today and Write's "sent" view are drawn in their code's order,
// so what's seen, Tab and a screen reader agree
// (tasks/films-today-tab-plan.md). Only Welcome moves its example card.
describe("the order of a phone's page", () => {
  const phone = "@media (max-width: 575.98px)";

  it("moves only Welcome's example card", () => {
    expect(has(".paper-welcome .paper-stack", "order: 2", phone)).toBe(true);
    expect(blocks(".paper-stack").some((b) => /order:/.test(b.body))).toBe(
      false,
    );
  });

  it("keeps Scribbles and his bubble in the page's flow on a phone, so they cover nothing", () => {
    // Under the card, not placed over it: big text pushes things down
    const rule = ".paper-today__scribbles";
    expect(blocks(rule).some((b) => b.media === "" && b.body.includes("position"))).toBe(false);
    // Only a wide screen places him against the card (and lower when it's "All done")
    const wide = "@media (min-width: 768px)";
    expect(has(rule, "position: absolute", wide)).toBe(true);
    expect(has(".paper-today__hero--done .paper-today__scribbles", "bottom: -40px", wide)).toBe(true);
  });
});
