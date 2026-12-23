// jsdom can't draw 3D, so this checks only how the model tells the page it
// failed: ScribblesLive listens for this event on his canvas.
import { expect, it } from "vitest";
import { Scribbles3D } from "./model";
import { applyActs, type Act, type Pose } from "./actions";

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

// The confetti plays once for each approval, so time off screen or in a
// hidden tab must not use it up
// The stretch waits too: on a phone he may be off screen when he wakes
it.each([["cheer", 2.6], ["wake", 2.4]])("starts the %s at the first frame he draws, not before", (name, lasts) => {
  const started = { state: { acts: [] as Act[], pokeAt: 0 } };
  Scribbles3D.prototype.startAct.call(started as unknown as Scribbles3D, name, 1);
  const [move] = started.state.acts;
  const group = () => ({ visible: false, children: [] });
  const view = {
    running: false,
    setFace: () => {},
    state: { acts: [move], st: "", mood: "happy" },
    fx: new Proxy({} as Record<string, unknown>, { get: (all, name: string) => (all[name] ??= group()) }),
  };
  const pose = { px: 0, py: 0, aZ: [0, 0], aX: [0, 0] } as unknown as Pose;
  const at = (t: number) => applyActs(view as unknown as Scribbles3D, t, pose);
  at(1);
  expect(move.t0).toBe(Infinity);
  view.running = true;
  at(60);
  expect(move.t0).toBe(60);
  at(62);
  expect(view.state.acts).toHaveLength(1);
  at(60.1 + lasts);
  expect(view.state.acts).toHaveLength(0);
});

// A browser can hand over several reports at once, oldest first: a quick
// scroll to him as he loads used to leave him standing still
it.each([
  ["off, then on", [false, true], true],
  ["on, then off", [true, false], false],
])("goes by the newest report of whether he is on screen: %s", (_, reports, onScreen) => {
  const view = { onScreen: !onScreen, woken: 0, wake() { this.woken++; } };
  const entries = reports.map((isIntersecting) => ({ isIntersecting }) as IntersectionObserverEntry);
  Scribbles3D.prototype.watched.call(view as unknown as Scribbles3D, entries);
  expect(view.onScreen).toBe(onScreen);
  expect(view.woken).toBe(1);
});
