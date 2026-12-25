// jsdom can't draw 3D, so this checks only how the model tells the page it
// failed: ScribblesLive listens for this event on his canvas.
import { afterEach, expect, it, vi } from "vitest";
import { Scribbles3D } from "./model";
import * as THREE from "three";
import { DUR, applyActs, type Act, type Pose } from "./actions";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.style.scrollPaddingBottom = "";
});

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
    seen: true,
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
  ["off, then on", [-1, 1], true],
  ["on, then off", [1, -1], false],
  // Part of him still moves, so he never freezes in sight
  ["all, then a little", [1, 0.1], true],
  ["off, then just touching the edge", [-1, 0], true],
])("goes by the newest report of whether he is on screen: %s", (_, reports, onScreen) => {
  const view = { onScreen: !onScreen, state: { acts: [] }, woken: 0, wake() { this.woken++; } };
  const entries = reports.map((part) => ({ intersectionRatio: Math.max(0, part), isIntersecting: part >= 0 }) as IntersectionObserverEntry);
  Scribbles3D.prototype.watched.call(view as unknown as Scribbles3D, entries);
  expect(view.onScreen).toBe(onScreen);
  expect(view.woken).toBe(1);
});

// On a phone the links are a bar over the page's foot. The confetti used to
// play behind it, unseen
it("doesn't count the room a page keeps for a bar at its foot, and looks again when the window changes", () => {
  const made: { rootMargin?: string; watching: Element[]; stopped: boolean }[] = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      watching: Element[] = [];
      stopped = false;
      constructor(_: unknown, options: IntersectionObserverInit) {
        made.push(Object.assign(this, options));
      }
      observe(el: Element) {
        this.watching.push(el);
      }
      disconnect() {
        this.stopped = true;
      }
    }
  );
  const canvas = document.createElement("canvas");
  const view = { canvas, foot: 0 };
  const look = () => Scribbles3D.prototype.watch.call(view as unknown as Scribbles3D);
  document.documentElement.style.scrollPaddingBottom = "84px";
  look();
  expect(made[0].rootMargin).toBe("0px 0px -84px 0px");
  expect(made[0].watching).toEqual([canvas]);
  // Nothing changed: the same watch goes on
  look();
  expect(made).toHaveLength(1);
  // Turned on its side: the bar is gone
  document.documentElement.style.scrollPaddingBottom = "0px";
  look();
  expect(made[0].stopped).toBe(true);
  expect(made[1].rootMargin).toBe("0px 0px 0px 0px");
});

// The real model, drawn on a clock this steps, with nothing to draw on
const standing = (mood: string, prop = "none") => {
  const canvas = document.createElement("canvas");
  Object.assign(canvas.dataset, { mood, prop });
  // jsdom has no 2D drawing either (the wood's grain)
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true }) as never
  );
  let clock = 0;
  let next: (() => void) | undefined;
  vi.stubGlobal("requestAnimationFrame", (frame: () => void) => {
    next = frame;
    return 1;
  });
  const model: Scribbles3D = Object.assign(Object.create(Scribbles3D.prototype), {
    canvas,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: { render: () => {}, setPixelRatio: () => {}, setSize: () => {} },
    state: { mood: "", look: "toy", prop: "", poke: null, pokeAt: -10, blinkAt: 2, gx: 0, gy: 0, tx: 0, ty: 0, acts: [], act: null, st: "", key: null, stickers: "" },
    now: () => clock,
    onScreen: true,
    seen: true,
    watch: () => {},
    running: false,
    dead: false,
    still: false,
    live: 1,
    drawn: 99,
  });
  model.loop = model.loop.bind(model);
  model.build("toy");
  model.sync();
  return {
    model,
    play: (name: string) => {
      canvas.dataset.act = `${name}:1`;
      model.sync();
    },
    mood: (now: string) => {
      canvas.dataset.mood = now;
      model.sync();
    },
    shows: (part: number) => model.watched([{ intersectionRatio: part, isIntersecting: part > 0 } as IntersectionObserverEntry]),
    // Steps until he stops asking for frames, or for this long
    run: (seconds: number, each = () => {}) => {
      const end = clock + seconds;
      let moved = 0;
      while (clock < end) {
        clock += 1 / 60;
        const frame = next;
        next = undefined;
        if (!frame) continue;
        frame();
        if (!model.running) continue;
        moved += 1 / 60;
        each();
      }
      return moved;
    },
  };
};
// How far a hand is from the middle of his body, whose half is about 0.43
const hand = (model: Scribbles3D, i: number) => {
  model.rig.updateMatrixWorld(true);
  return Math.abs(model.body.worldToLocal(model.arms[i].handMesh!.getWorldPosition(new THREE.Vector3())).x);
};

// Every move, in every mood, ends within the 5 seconds of WCAG 2.2.2
it.each(Object.keys(DUR).filter((name) => name !== "nod").flatMap((name) => ["idle", "happy", "worried"].map((mood) => [name, mood])))(
  "stops within 5 seconds of starting the %s (%s)",
  (name, mood) => {
    const he = standing(mood);
    he.run(6);
    he.play(name);
    const moved = he.run(10);
    expect(moved).toBeGreaterThan(DUR[name]);
    expect(moved).toBeLessThan(5);
  }
);

// Happy, his arms are up already: raised once more they went into his body
it.each([["cheer", [0, 1]], ["highfive", [1]], ["hear", [1]], ["idea", [1]], ["dance", [0, 1]], ["wake", [0, 1]]] as const)(
  "keeps his hands clear of his body in a happy %s",
  (name, hands) => {
    const he = standing("happy");
    he.run(6);
    he.play(name);
    let nearest = 9;
    he.run(8, () => hands.forEach((i) => (nearest = Math.min(nearest, hand(he.model, i)))));
    expect(nearest).toBeGreaterThan(0.43);
  }
);

it("keeps his tip on the line he scribbles, with no happy hop", () => {
  const he = standing("happy");
  he.run(6);
  he.play("scribble");
  he.run(0.6);
  let highest = 0;
  he.run(1.8, () => (highest = Math.max(highest, he.model.rig.position.y)));
  expect(highest).toBeLessThan(0.01);
});

it("never stops with his eyes shut", () => {
  const he = standing("idle");
  // A blink due at every moment around his stop
  for (let due = 4; due < 5; due += 0.02) {
    he.mood(he.model.state.mood === "idle" ? "happy" : "idle");
    const from = he.model.now();
    he.run(1.5);
    he.model.state.blinkAt = from + due;
    he.run(6);
    expect(he.model.running).toBe(false);
    expect(he.model.eyes[0].eye.scale.y).toBe(1);
  }
});

it("plays a new mood in full after a move that ran out while he was away", () => {
  const he = standing("idle");
  he.run(6);
  he.play("dance");
  he.run(0.5);
  he.model.onScreen = false;
  he.run(0.1);
  he.mood("happy");
  he.run(30);
  he.model.onScreen = true;
  he.model.wake();
  expect(he.run(10)).toBeGreaterThan(4);
});

it("plays a mood that came up during a move in full", () => {
  const he = standing("idle");
  he.run(6);
  he.play("hear");
  he.run(1.9);
  he.mood("worried");
  expect(he.run(10)).toBeGreaterThan(4);
});

it.each(["cheer", "wake"])("holds the %s until half of him shows, and doesn't keep moving meanwhile", (name) => {
  const he = standing("happy");
  he.shows(0.1);
  he.play(name);
  const [move] = he.model.state.acts;
  expect(he.run(20)).toBeLessThan(5);
  expect(move.t0).toBe(Infinity);
  he.shows(0.6);
  // Scrolled on until only a little shows: he goes on, in sight, to the end
  he.run(0.5);
  expect(move.t0).toBeLessThan(Infinity);
  he.shows(0.1);
  he.run(10);
  expect(he.model.state.acts).toHaveLength(0);
  expect(he.model.running).toBe(false);
});
