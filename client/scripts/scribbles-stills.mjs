// Renders still pictures of 3D Scribbles into public/scribbles/, one per
// mood and prop and one of his shadow, at 1x and 2x. Run it by hand from client/ when the model
// changes, then commit the pictures. It needs Playwright and its Chromium
// (WebGL runs in software), so it is not part of the build or CI. With them
// installed globally (`npm i -g playwright && npx playwright install
// chromium`), run:
//
//   NODE_PATH=$(npm root -g) node scripts/scribbles-stills.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../public/scribbles");
const MOODS = ["idle", "happy", "thinking", "worried"];
const PROPS = ["none", "note", "check", "tape"];
// 1x is the biggest size the app shows him (210px wide); 2x for sharp screens
const WIDTH = 210;
const HEIGHT = 273;

// Bundle the model into one script the page can load
const result = await build({
  configFile: false,
  logLevel: "warn",
  build: {
    write: false,
    minify: true,
    lib: { entry: resolve(here, "../src/scribbles/model/model.ts"), formats: ["iife"], name: "Scribbles3DModel" },
  },
});
const code = result[0].output[0].code;

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
mkdirSync(out, { recursive: true });
for (const scale of [1, 2]) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: scale });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><canvas data-s3d data-still="1" data-mood="idle" data-prop="none" style="display:block;width:${WIDTH}px;height:${HEIGHT}px"></canvas></body></html>`,
  );
  await page.addScriptTag({ content: code });
  await page.evaluate(() => (window.view = new window.Scribbles3DModel.Scribbles3D(document.querySelector("canvas"))));
  // One more picture: his shadow alone, which stays on the floor while he hops
  for (const mood of [...MOODS, "shadow"]) {
    for (const prop of mood === "shadow" ? ["only"] : PROPS) {
      await page.evaluate(([m, p]) => {
        const c = document.querySelector("canvas");
        const alone = m === "shadow";
        window.view.rig.visible = !alone;
        c.dataset.shadow = alone ? "1" : "0";
        c.dataset.mood = alone ? "idle" : m;
        c.dataset.prop = alone ? "none" : p;
      }, [mood, prop]);
      await page.waitForTimeout(150);
      // The canvas must draw every pixel of the picture, not stretch a smaller one
      const [w, h] = await page.evaluate(() => [document.querySelector("canvas").width, document.querySelector("canvas").height]);
      if (w !== WIDTH * scale || h !== HEIGHT * scale) throw new Error(`canvas drew ${w}x${h}, not ${WIDTH * scale}x${HEIGHT * scale}`);
      const png = await page.locator("canvas").screenshot({ omitBackground: true });
      // Turn the PNG into WebP in the page, so no image tool is needed
      const webp = await page.evaluate(async (b64) => {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d").drawImage(img, 0, 0);
        return c.toDataURL("image/webp", 0.9).split(",")[1];
      }, png.toString("base64"));
      const name = `${mood === "shadow" ? mood : `${mood}-${prop}`}@${scale}x.webp`;
      writeFileSync(resolve(out, name), Buffer.from(webp, "base64"));
      console.log("wrote", name);
    }
  }
  await page.close();
}
await browser.close();
