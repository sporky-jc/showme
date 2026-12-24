import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import tellList from "../../backend/public/tellList";

// A missing picture doesn't show up as an error on the site: Netlify answers
// any address it doesn't know with the home page. So check the folder's own
// list of names, which also catches a wrong capital letter on a Mac.
describe("every day's picture", () => {
  const files = readdirSync(resolve(process.cwd(), "public/sentenceimages"));

  it.each(tellList.map(({ id, image }) => [id, image]))("%s has its file", (_id, image) => {
    expect(files.map((file) => `/sentenceimages/${file}`)).toContain(image);
  });
});
