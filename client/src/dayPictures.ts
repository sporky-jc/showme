import type { TellSentence } from "./api/types";
import focus from "./dayPictures/focus.json";
import sources from "./dayPictures/sources.json";

// Each day's picture, in a few sizes, so a phone doesn't download one 1000px
// wide to show it in an 84px square (tasks/claude-focused-keller-6tvs53-plan.md).
//
// The browser gets a list of choices (srcset) and how wide the picture will
// be drawn (sizes), and picks one that is sharp enough for its screen:
// - the smaller copies in dayPictures/, made by scripts/day-pictures.py. The
//   build puts a fingerprint in their names, so browsers keep them for a year;
// - the original in public/sentenceimages/, with its fingerprint after "?v=".
// A changed picture gets new addresses, so nobody is shown the old one.

// (no-inline: Vite would pack the smallest into the code itself)
const copies = import.meta.glob<string>("./dayPictures/*.webp", { eager: true, query: "?url&no-inline", import: "default" });

type Source = { image: string; print: string; width: number; height: number; copies: number[] };
const known = new Map<string, Source>(Object.entries(sources));

// How wide the picture is drawn on each page, from its boxes in
// theme/paper.css: change them together. The boxes crop the picture to fill
// them (object-fit: cover), so a wide one is drawn wider than its box.
// `tall(h)` is how wide it is when it fills a box h pixels tall.
const SIZES = {
  // The Gallery's cards, and the one on Pick a frame (up to 348px wide)
  gallery: (tall: (height: number) => number) =>
    `(max-width: 575.98px) ${Math.max(84, tall(84))}px, ` +
    `(max-width: 899.98px) max(43vw, ${Math.max(348, tall(160))}px), ` +
    `${Math.max(348, tall(160))}px`,
  // Today and Write say the same, so they pick the same file: a student goes
  // from one to the other, and Write's picture is there at once. (Write's
  // boxes are 84px square, or 360px wide on a wide screen. It has an <img>
  // for each, and the browser downloads for the hidden one too.)
  // Today's box is half as high as it is wide on a phone, or less.
  today: (tall: (height: number) => number) =>
    `(max-width: 767.98px) ${Math.max(91, tall(45.5))}vw, ${Math.max(360, tall(270))}px`,
};

// Which part of a picture to keep when a box crops it: percent from the left
// and from the top. A picture that isn't here keeps its middle.
const keep = new Map<string, number[]>(Object.entries(focus));

// What a Tell's <img> needs. A picture this build has no copies of (a new
// Tell, or one whose picture the server has changed) is the server's own.
export const dayPicture = (
  tell: Partial<Pick<TellSentence, "id" | "image">> | undefined,
  place: keyof typeof SIZES
): { src: string; srcSet?: string; sizes?: string; style?: { objectPosition: string } } | undefined => {
  if (!tell?.image) return undefined;
  const source = tell.id === undefined ? undefined : known.get(tell.id);
  if (!source || source.image !== tell.image) return { src: tell.image };
  // Encoded: a space would end an address in the list
  const original = `${encodeURI(source.image)}?v=${source.print}`;
  const [left, top] = keep.get(tell.id!) ?? [];
  return {
    ...(left !== undefined && { style: { objectPosition: `${left}% ${top}%` } }),
    sizes: SIZES[place]((height) => Math.ceil((height * source.width) / source.height)),
    srcSet: [
      ...source.copies.map((width) => `${copies[`./dayPictures/${tell.id}-${source.print}-${width}.webp`]} ${width}w`),
      `${original} ${source.width}w`,
    ].join(", "),
    src: original,
  };
};
