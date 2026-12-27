import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import tellList from "../../backend/public/tellList";
import { dayPicture } from "./dayPictures";
import focus from "./dayPictures/focus.json";
import sources from "./dayPictures/sources.json";

const inClient = (path: string) => resolve(process.cwd(), path);

// A missing picture doesn't show up as an error on the site: Netlify answers
// any address it doesn't know with the home page. So check the folder's own
// list of names, which also catches a wrong capital letter on a Mac.
describe("every day's picture", () => {
  const files = readdirSync(inClient("public/sentenceimages"));

  it.each(tellList.map(({ id, image }) => [id, image]))("%s has its file", (_id, image) => {
    expect(files.map((file) => `/sentenceimages/${file}`)).toContain(image);
  });
});

// If one of these fails, a day's picture was changed without making its
// smaller copies again: run `python3 scripts/day-pictures.py` from client/
describe("the smaller copies", () => {
  it.each(tellList.map(({ id, image }) => [id, image]))("%s's were made from its picture", (id, image) => {
    const source = sources[id as keyof typeof sources];
    const original = readFileSync(inClient(`public${image}`));
    expect(source.image).toBe(image);
    expect(source.print).toBe(createHash("sha256").update(original).digest("hex").slice(0, 8));
  });

  it("are all there, with none left over", () => {
    const listed = Object.entries(sources).flatMap(([id, { copies, print }]) => copies.map((width) => `${id}-${print}-${width}.webp`));
    const files = readdirSync(inClient("src/dayPictures")).filter((file) => file.endsWith(".webp"));
    expect(files.sort()).toEqual(listed.sort());
    expect(Object.keys(sources)).toEqual(tellList.map(({ id }) => id));
  });
});

describe("dayPicture", () => {
  const day = (id: string) => tellList.find((tell) => tell.id === id)!;

  it("offers the copies, then the original with its fingerprint", () => {
    const { src, srcSet } = dayPicture(day("day15"), "gallery")!;
    const original = `/sentenceimages/day%2015%20-%20Godzilla.jpg?v=${sources.day15.print}`;
    expect(src).toBe(original);
    const choices = srcSet!.split(", ");
    expect(choices).toHaveLength(3);
    expect(choices[0]).toMatch(/day15-\w+-480\S*\.webp\S* 480w$/);
    expect(choices[1]).toMatch(/day15-\w+-840\S*\.webp\S* 840w$/);
    expect(choices[2]).toBe(`${original} 1000w`);
  });

  // A space or a comma would end an address early
  it.each(tellList.map((tell) => [tell.id, tell] as const))("%s's list of choices can be read", (_id, tell) => {
    for (const choice of dayPicture(tell, "gallery")!.srcSet!.split(", ")) expect(choice).toMatch(/^[^\s,]+ \d+w$/);
  });

  it("allows for the sides a frame crops off a very wide picture", () => {
    // Day 13 is 854 x 351: 205px wide when it fills an 84px square
    expect(dayPicture(day("day13"), "gallery")!.sizes).toMatch(/^\(max-width: 575\.98px\) 205px,/);
    // Day 32 is tall: as wide as the square
    expect(dayPicture(day("day32"), "gallery")!.sizes).toMatch(/^\(max-width: 575\.98px\) 84px,/);
  });

  it("is as wide as Today's box, or wider for a very wide picture", () => {
    expect(dayPicture(day("day15"), "today")!.sizes).toBe("(max-width: 767.98px) 91vw, 405px");
    expect(dayPicture(day("day13"), "today")!.sizes).toMatch(/^\(max-width: 767\.98px\) 111vw,/);
  });

  it("keeps the main part in view when a box crops the picture", () => {
    const [left, top] = focus.day10;
    for (const place of ["gallery", "today"] as const)
      expect(dayPicture(day("day10"), place)!.style).toEqual({ objectPosition: `${left}% ${top}%` });
    // Nothing to say about a picture whose middle is the main part
    expect(dayPicture(day("day15"), "today")).not.toHaveProperty("style");
  });

  it.each(Object.entries(focus))("%s's part to keep is a real day's, in percent", (id, spot) => {
    expect(Object.keys(sources)).toContain(id);
    expect(spot).toHaveLength(2);
    for (const percent of spot) expect(percent >= 0 && percent <= 100).toBe(true);
  });

  it("shows the server's own picture when it has no copies of it", () => {
    expect(dayPicture({ id: "t-snow-day", image: "/snow.jpg" }, "today")).toEqual({ src: "/snow.jpg" });
    // The server's picture for a day has changed since this page was built
    expect(dayPicture({ id: "day15", image: "/new.jpg" }, "today")).toEqual({ src: "/new.jpg" });
    // A list saved before Tells had ids
    expect(dayPicture({ image: day("day15").image }, "today")).toEqual({ src: day("day15").image });
    // Names every object has aren't days
    expect(dayPicture({ id: "constructor", image: "/x.jpg" }, "today")).toEqual({ src: "/x.jpg" });
  });

  it("has nothing for no Tell, or a Tell with no picture", () => {
    expect(dayPicture(undefined, "gallery")).toBeUndefined();
    expect(dayPicture({ id: "day15", image: "" }, "today")).toBeUndefined();
  });
});
