// jsdom can't draw 3D, so this checks only how the model tells the page it
// failed: ScribblesLive listens for this event on his canvas.
import { expect, it } from "vitest";
import { Scribbles3D } from "./model";

it("tells the page once, from his canvas, that he can't draw", () => {
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  let heard = 0;
  document.addEventListener("scribbles-fallback", () => heard++);
  const view = { dead: false, canvas };
  Scribbles3D.prototype.fail.call(view as unknown as Scribbles3D);
  Scribbles3D.prototype.fail.call(view as unknown as Scribbles3D);
  expect(heard).toBe(1);
  expect(view.dead).toBe(true);
  canvas.remove();
});
