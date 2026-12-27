import { expect, it, vi } from "vitest";
import { dayPicture } from "./dayPictures";

// Our own pictures are nearly all one shape, so these two are made up
vi.mock("./dayPictures/sources.json", () => ({
  default: {
    day13: { image: "/wide.jpg", print: "00000000", width: 854, height: 351, copies: [] },
    day32: { image: "/tall.jpg", print: "00000000", width: 500, height: 700, copies: [] },
  },
}));

it("allows for the sides a box crops off a very wide picture", () => {
  // 205px wide when it fills the gallery's 84px square
  const wide = { id: "day13", image: "/wide.jpg" };
  expect(dayPicture(wide, "gallery")!.sizes).toMatch(/^\(max-width: 575\.98px\) 205px,/);
  // Wider than Today's box too, which is half as high as it is wide
  expect(dayPicture(wide, "today")!.sizes).toMatch(/^\(max-width: 767\.98px\) 111vw,/);
});

it("asks for no more than the box for a tall picture", () => {
  const tall = { id: "day32", image: "/tall.jpg" };
  expect(dayPicture(tall, "gallery")!.sizes).toMatch(/^\(max-width: 575\.98px\) 84px,/);
});
