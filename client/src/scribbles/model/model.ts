// Scribbles in real 3D (three.js). `new Scribbles3D(canvas)` draws him on a
// canvas and follows its data- attributes (dispose() when it leaves the page):
//   data-mood  idle | happy | thinking | worried
//   data-look  toy | wood | clay
//   data-prop  none | note | check | tape
//   data-poke  a number: each change plays one poke
//   data-still "1": one still frame, no loop (and always under reduced motion)
//   data-turn  degrees to turn him (still frames)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DUR, applyActs, buildFx, empty, hideFx, setStickers, smooth, type Act, type Fx, type Pose } from './actions';

const INK = 0x20304a;
// After each change he moves, then eases to a stop from FADE_AT seconds
// (over 1.2 s, dots and drop too) and stops drawing at SETTLED: all within
// 5 s, so no motion runs longer than WCAG 2.2.2 allows
const FADE_AT = 3.4;
const SETTLED = 5;
// How much of him must show for the confetti and the stretch to start
const HALF = 0.5;
// Acts that start when he is first seen
const SEEN = ['cheer', 'wake'];
const waiting = (a: Act) => a.t0 === Infinity;
const R = 0.5; // hexagon corner radius
const A = R * Math.sqrt(3) / 2; // across-flats half width
const H = 1.9; // painted body height
const FZ = A + 0.03; // front face, with the bevel

type Look = {
  paint: THREE.MeshPhysicalMaterialParameters & { color: number };
  metal: THREE.MeshPhysicalMaterialParameters;
  rubber: THREE.MeshPhysicalMaterialParameters;
  wood: number; env: number; grain?: boolean; plush?: boolean;
};
const LOOKS: Record<string, Look> = {
  toy: {
    paint: { color: 0xffb800, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 },
    metal: { color: 0xd5dde6, metalness: 1, roughness: 0.22 },
    rubber: { color: 0xff8fa6, roughness: 0.55, sheen: 0.6, sheenColor: 0xffffff },
    wood: 0xf3cf9f, env: 0.9,
  },
  wood: {
    paint: { color: 0xf2a500, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 },
    metal: { color: 0xd9b25a, metalness: 1, roughness: 0.3 },
    rubber: { color: 0xf27f97, roughness: 0.85 },
    wood: 0xe8bd85, env: 0.8, grain: true,
  },
  plush: {
    paint: { color: 0xffc93c, roughness: 1, sheen: 1, sheenRoughness: 0.4, sheenColor: 0xfff6d0 },
    metal: { color: 0xd7dee8, metalness: 0, roughness: 1, sheen: 1, sheenColor: 0xffffff },
    rubber: { color: 0xff9fb0, roughness: 1, sheen: 1, sheenColor: 0xffffff },
    wood: 0xf6d6ae, env: 0.65, plush: true,
  },
};

const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function radialTexture(inner: string, outer: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function grainTexture(base: number, strong: boolean) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#' + base.toString(16).padStart(6, '0');
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < (strong ? 70 : 30); i++) {
    g.strokeStyle = `rgba(150,95,40,${(strong ? 0.12 : 0.06) + Math.random() * 0.1})`;
    g.lineWidth = 1 + Math.random() * 2;
    const x = Math.random() * 256;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y <= 256; y += 32) g.lineTo(x + Math.sin(y * 0.03 + i) * 6, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function hexShape(r: number, rc: number) {
  const s = new THREE.Shape();
  const pts = [];
  for (let i = 0; i < 6; i++) pts.push(new THREE.Vector2(Math.cos((i * Math.PI) / 3) * r, Math.sin((i * Math.PI) / 3) * r));
  for (let i = 0; i < 6; i++) {
    const p = pts[i], prev = pts[(i + 5) % 6], next = pts[(i + 1) % 6];
    const a = p.clone().lerp(prev, rc / r), b = p.clone().lerp(next, rc / r);
    if (i === 0) s.moveTo(a.x, a.y); else s.lineTo(a.x, a.y);
    s.quadraticCurveTo(p.x, p.y, b.x, b.y);
  }
  s.closePath();
  return s;
}

// Arm rig: shoulder -> upper arm -> elbow -> forearm -> hand.
// Each pose is [left, right], each {a: out/up, f: forward, e: elbow bend}.
const L1 = 0.29, L2 = 0.26, AR = 0.062;
type ArmPose = { a: number; f: number; e: number };
const { lerp } = THREE.MathUtils;
const IDLE: ArmPose = { a: 0.55, f: 0.2, e: 0.45 };
const ARMS: Record<string, ArmPose[]> = {
  idle: [IDLE, IDLE],
  happy: [{ a: 2.25, f: 0.15, e: 0.55 }, { a: 2.25, f: 0.15, e: 0.55 }],
  thinking: [{ a: -0.35, f: 1.05, e: 1.75 }, IDLE],
  worried: [{ a: -0.2, f: 0.75, e: 1.05 }, { a: -0.2, f: 0.75, e: 1.05 }],
};
const HOLD: ArmPose = { a: 0.15, f: 0.95, e: 1.15 };
const SPRING_K = 170, SPRING_C = 2 * 0.6 * Math.sqrt(SPRING_K);

type Joint = { v: number; s: number };
type Arm = {
  side: number; group: THREE.Group; mesh: null; shoulder?: THREE.Group; elbow?: THREE.Group;
  handMesh?: THREE.Mesh; j: Record<string, Joint> | null; pose?: ArmPose; end?: boolean;
};
type State = {
  mood: string; look: string; prop: string; poke: string | null; pokeAt: number; blinkAt: number;
  gx: number; gy: number; tx: number; ty: number; acts: Act[]; act: string | null; st: string;
  key: string | null; keyAt?: number; stickers: string | null; moodAt?: number; wakeAt?: number;
};

// His turn, his leans and how high he is
type BodyPose = { ry: number; rz: number; rx: number; hop: number };
// How he stands in his pictures
const STILL = {
  turn: (mood: string) => (mood === 'thinking' ? -0.25 : -0.32),
  lean: (mood: string) => (mood === 'thinking' ? 0.12 : 0),
};
const BLEND = 0.25;
// A turn the short way round: a full spin ends where it began
const short = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

export class Scribbles3D {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  t0: number;
  state: State;
  onPointer: (e: PointerEvent) => void;
  ro: ResizeObserver;
  mo: MutationObserver;
  mq: MediaQueryList | null;
  onMq: () => void;
  onLost: (e: Event) => void;
  io?: IntersectionObserver;
  // Pixels at the window's foot where he can't be seen
  foot = 0;
  onWindow: () => void;
  onVis: () => void;
  // Until the browser says he is on the screen, he draws no moving frame
  onScreen = false;
  // At least half of him shows
  seen = false;
  running = false;
  dead = false;
  still = false;
  live = 1;
  // How long after waking the last moving frame was drawn. Under SETTLED,
  // he stopped mid-move (hidden tab, scrolled away) and finishes it when he
  // comes back; 0 is a change he hasn't shown yet: his new mood plays from
  // its start (a poke or other short act made while he was away is over)
  drawn = 99;
  armT?: number;
  lastHop?: number;
  // The pose last drawn, what he was doing then, and what is left to blend
  // away of the jump from it to a new one (carry)
  pose?: BodyPose;
  doing = '';
  wasLive = 0;
  stopped = false;
  gap?: BodyPose & { at: number };
  // The last frame before he stops is drawn at the screen's full sharpness
  sharp = false;
  root!: THREE.Group;
  rig!: THREE.Group;
  body!: THREE.Group;
  topY = 0;
  face!: THREE.Group;
  eyes!: { eye: THREE.Group; pupil: THREE.Group }[];
  // His closed eyes, for a nap: two curved lines
  lids!: THREE.Group;
  brows!: THREE.Group;
  mouth!: THREE.Group;
  inkMat!: THREE.MeshPhysicalMaterial;
  arms!: Arm[];
  hand!: THREE.MeshPhysicalMaterial;
  dots!: THREE.Group;
  drop!: THREE.Group;
  held!: THREE.Group;
  sparks!: THREE.Group;
  shadow!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  A = A;
  height = 0;
  fx!: Fx;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    // If anything after this fails, let go of the WebGL context and the
    // listeners before the page falls back to the picture
    try {
      this.renderer.toneMapping = THREE.NeutralToneMapping;
      this.renderer.toneMappingExposure = 1.0;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.scene = new THREE.Scene();
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
      this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
      this.camera.position.set(0, 2.5, 9.2);
      this.camera.lookAt(0, 2.0, 0);

      const key = new THREE.DirectionalLight(0xfff1dd, 2.3); key.position.set(3, 5, 4);
      const rim = new THREE.DirectionalLight(0xbfe6ff, 2.4); rim.position.set(-3.5, 3, -4);
      const rim2 = new THREE.DirectionalLight(0xffd6e0, 1.2); rim2.position.set(4, 1, -3);
      this.scene.add(key, rim, rim2, new THREE.HemisphereLight(0xffffff, 0xcfe9dc, 0.6));

      this.t0 = performance.now();
      this.state = { mood: '', look: '', prop: '', poke: null, pokeAt: -10, blinkAt: 2, gx: 0, gy: 0, tx: 0, ty: 0, acts: [], act: null, st: '', key: null, stickers: '' };
      this.build('toy');
      this.onPointer = (e: PointerEvent) => {
        if (this.canvas.dataset.follow === '0') return;
        const r = this.canvas.getBoundingClientRect();
        this.state.tx = THREE.MathUtils.clamp((e.clientX - (r.left + r.width / 2)) / 400, -1, 1);
        this.state.ty = THREE.MathUtils.clamp((e.clientY - (r.top + r.height * 0.35)) / 400, -1, 1);
      };
      window.addEventListener('pointermove', this.onPointer);
      this.loop = this.loop.bind(this);
      this.still = this.isStill();
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
      this.resize();
      this.sync();
      this.mo = new MutationObserver(() => this.sync());
      this.mo.observe(canvas, { attributes: true });
      // Reduced motion can be turned on while the page is open.
      this.mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      this.onMq = () => { this.state.wakeAt = this.now(); this.sync(); };
      if (this.mq && this.mq.addEventListener) this.mq.addEventListener('change', this.onMq);
      // If the GPU drops the canvas, stop and tell the page to show the picture.
      this.onLost = (e: Event) => { e.preventDefault(); this.fail(); };
      canvas.addEventListener('webglcontextlost', this.onLost);
      // No drawing while he is off screen or the tab is hidden
      // (a frame later, when the page has settled its bar)
      this.onWindow = () => requestAnimationFrame(() => this.watch());
      window.addEventListener('resize', this.onWindow);
      this.onVis = () => this.wake();
      document.addEventListener('visibilitychange', this.onVis);
      this.wake();
    } catch (e) {
      this.dispose();
      throw e;
    }
  }

  isStill() { return this.canvas.dataset.still === '1' || reduceMotion(); }

  // Something went wrong: stop, and tell the page to show his picture instead
  fail() {
    if (this.dead) return;
    this.dead = true;
    this.canvas.dispatchEvent(new CustomEvent('scribbles-fallback', { bubbles: true }));
  }

  // Draw one frame; a drawing error shows the picture instead
  paint(t: number, still: boolean) {
    try { this.draw(t, still); } catch { this.fail(); }
  }

  // Watch whether he is on the screen. The part of the window that a page
  // keeps clear for a bar at its foot (scroll-padding-bottom, paper.css)
  // doesn't count: behind the phone's bar nobody sees him. The bar can come,
  // go or grow when the window changes size.
  watch() {
    if (this.dead) return;
    const foot = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
    if (this.io && foot === this.foot) return;
    this.foot = foot;
    this.io?.disconnect();
    this.io = new IntersectionObserver((entries) => this.watched(entries), { rootMargin: `0px 0px ${-foot}px 0px`, threshold: [0, HALF] });
    this.io.observe(this.canvas);
  }

  // He moves while any of him shows, so he never freezes in sight. A move
  // that waits to be seen starts once half of him does. Reports can come
  // several at once, oldest first: only the newest counts
  watched(entries: IntersectionObserverEntry[]) {
    const { isIntersecting, intersectionRatio } = entries[entries.length - 1];
    // (touching the edge counts: the next report comes only at half)
    this.onScreen = isIntersecting;
    this.seen = intersectionRatio >= HALF;
    // He may have settled while it waited
    if (this.seen && this.state.acts.some(waiting)) this.state.wakeAt = this.now();
    this.wake();
  }

  // Start asking for frames, if he may move and isn't already
  wake() {
    this.watch(); // the page's bar may have changed since
    if (this.running || this.dead || this.still || !this.onScreen || document.hidden) return;
    this.running = true;
    requestAnimationFrame(this.loop);
  }

  mat(opts: THREE.MeshPhysicalMaterialParameters) { return new THREE.MeshPhysicalMaterial(opts); }

  build(lookName: string) {
    const L = LOOKS[lookName] || LOOKS.toy;
    if (this.root) this.scene.remove(this.root);
    const root = (this.root = new THREE.Group());
    const rig = (this.rig = new THREE.Group());
    root.add(rig);
    this.scene.add(root);
    const body = (this.body = new THREE.Group());
    body.position.y = 0.85; // the tip sits on the rig's origin
    if (L.plush) { body.scale.set(1.18, 0.86, 1.18); body.position.y = 0.85 * 0.86; }
    rig.add(body);
    const clayish = lookName === "plush";
    const ink = this.mat({ color: INK, roughness: clayish ? 0.9 : 0.45, clearcoat: clayish ? 0 : 0.5 });

    // Painted six-sided body, with soft edges
    const g = new THREE.ExtrudeGeometry(hexShape(R, 0.07), { depth: H, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    // (the hexagon's flat sides now face front and back)
    const paint = new THREE.Mesh(g, this.mat(L.paint));
    body.add(paint);
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.34, H - 0.02), this.mat({ ...L.paint, color: new THREE.Color(L.paint.color).offsetHSL(-0.012, 0.02, -0.07) }));
    stripe.position.set(0, H / 2, FZ + 0.001);
    body.add(stripe);
    [-1, 1].forEach((side) => {
      const st = stripe.clone();
      const ang = side * (Math.PI / 3) * 2;
      st.position.set(Math.sin(ang) * (FZ + 0.001), H / 2, Math.cos(ang) * (FZ + 0.001));
      st.rotation.y = ang;
      body.add(st);
    });

    // Metal band with ridges
    const prof: THREE.Vector2[] = [];
    const fy0 = H + 0.02, fh = 0.34;
    prof.push(new THREE.Vector2(0.001, fy0));
    for (let i = 0; i <= 24; i++) {
      const y = fy0 + (fh * i) / 24;
      const ridge = Math.abs(Math.sin((i / 24) * Math.PI * 4)) * 0.018;
      prof.push(new THREE.Vector2(R + 0.03 + ridge, y));
    }
    prof.push(new THREE.Vector2(0.001, fy0 + fh));
    body.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), this.mat(L.metal)));

    // Eraser, rounded on top
    const ep = [new THREE.Vector2(0.001, fy0 + fh - 0.02)];
    const er = R - 0.01, eh = 0.26, rr = 0.14;
    ep.push(new THREE.Vector2(er, fy0 + fh - 0.02));
    ep.push(new THREE.Vector2(er, fy0 + fh + eh - rr));
    for (let i = 1; i <= 10; i++) {
      const a = (i / 10) * (Math.PI / 2);
      ep.push(new THREE.Vector2(er - rr + Math.cos(a) * rr, fy0 + fh + eh - rr + Math.sin(a) * rr));
    }
    ep.push(new THREE.Vector2(0.001, fy0 + fh + eh));
    body.add(new THREE.Mesh(new THREE.LatheGeometry(ep, 48), this.mat(L.rubber)));
    this.topY = fy0 + fh + eh;

    // Sharpened wood cone and graphite point
    const woodMat = this.mat({ map: grainTexture(L.wood, !!L.grain), roughness: 0.75 });
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(A + 0.02, 0.1, 0.66, 48, 1, true), woodMat);
    cone.position.y = -0.33 - 0.01;
    body.add(cone);
    const lead = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 32), this.mat({ color: 0x2b313d, metalness: 0.5, roughness: 0.3 }));
    lead.rotation.x = Math.PI;
    lead.position.y = -0.77;
    body.add(lead);

    // Face
    const face = (this.face = new THREE.Group());
    face.position.set(0, 1.32, FZ);
    body.add(face);
    const white = this.mat({ color: 0xffffff, roughness: 0.15, clearcoat: 1 });
    const pupilMat = this.mat({ color: 0x141c2b, roughness: 0.1, clearcoat: 1 });
    this.eyes = [-1, 1].map((side) => {
      const eye = new THREE.Group();
      eye.position.set(side * 0.165, 0, -0.04);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.155, 32, 24), white);
      ball.scale.set(1, 1.15, 0.8);
      eye.add(ball);
      const pupil = new THREE.Group();
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.082, 24, 16), pupilMat);
      p.scale.z = 0.55;
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      glint.position.set(0.028, 0.034, 0.04);
      pupil.add(p, glint);
      pupil.position.z = 0.115;
      eye.add(pupil);
      face.add(eye);
      return { eye, pupil };
    });
    this.brows = new THREE.Group();
    face.add(this.brows);
    this.mouth = new THREE.Group();
    this.mouth.position.set(0, -0.27, 0.005);
    face.add(this.mouth);
    this.inkMat = ink;
    this.lids = new THREE.Group();
    [-0.165, 0.165].forEach((x) => {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x - 0.11, 0.02, 0.02), new THREE.Vector3(x, -0.12, 0.05), new THREE.Vector3(x + 0.11, 0.02, 0.02));
      this.lids.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.022, 8), this.inkMat));
    });
    this.lids.visible = false;
    face.add(this.lids);

    // Cheeks on the two sides next to the face
    const blush = new THREE.MeshBasicMaterial({ map: radialTexture('rgba(255,120,150,0.75)', 'rgba(255,120,150,0)'), transparent: true, depthWrite: false });
    [-1, 1].forEach((side) => {
      const c = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24), blush);
      const ang = side * (Math.PI / 3);
      c.position.set(Math.sin(ang) * (A + 0.034), 1.07, Math.cos(ang) * (A + 0.034));
      c.rotation.y = ang;
      body.add(c);
    });

    // Arms
    this.arms = [-1, 1].map((side) => {
      const g2 = new THREE.Group();
      g2.position.set(side * (R + 0.02), 0.98, 0);
      body.add(g2);
      return { side, group: g2, mesh: null, j: null };
    });
    this.hand = this.mat({ color: INK, roughness: clayish ? 0.9 : 0.4, clearcoat: clayish ? 0 : 0.6 });

    // Thought dots, sweat drop, held thing, sparks
    this.dots = new THREE.Group();
    const violet = this.mat({ color: 0x7a5cff, roughness: 0.2, clearcoat: 1 });
    ([[0.5, 2.72, 0.06], [0.7, 2.93, 0.075], [0.94, 3.16, 0.09]] as const).forEach(([x, y, r]) => {
      const d = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), violet);
      d.position.set(x, y, 0.2);
      this.dots.add(d);
    });
    body.add(this.dots);
    const drop = (this.drop = new THREE.Group());
    const dm = this.mat({ color: 0x8fd3ff, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.92 });
    const ds = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), dm);
    const dc = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.11, 20), dm);
    dc.position.y = 0.075;
    drop.add(ds, dc);
    drop.position.set(0.36, 1.62, FZ - 0.02);
    body.add(drop);
    this.held = new THREE.Group();
    body.add(this.held);
    this.sparks = new THREE.Group();
    rig.add(this.sparks);
    [0xffc93c, 0x7fd3ff, 0xff9fb0, 0x6fe0d3].forEach((c, i) => {
      const s = new THREE.Shape();
      for (let k = 0; k < 10; k++) {
        const rad = k % 2 ? 0.05 : 0.12, a = (k / 10) * Math.PI * 2;
        if (k) s.lineTo(Math.sin(a) * rad, Math.cos(a) * rad);
        else s.moveTo(0, rad);
      }
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: c, transparent: true }));
      m.userData.dir = new THREE.Vector3(Math.cos(i * 1.7 + 0.4), 0.6 + (i % 2) * 0.4, 0.4).normalize();
      this.sparks.add(m);
    });
    this.sparks.visible = false;

    // Soft shadow on the floor
    const sh = (this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.0), new THREE.MeshBasicMaterial({ map: radialTexture('rgba(32,48,74,0.5)', 'rgba(32,48,74,0)'), transparent: true, depthWrite: false })));
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.0;
    root.add(sh);
    root.position.y = 0;

    this.A = A;
    this.height = 0.85 + this.topY;
    buildFx(this);
    this.state.mood = '';
    this.state.prop = '';
    this.state.stickers = null;
  }

  setArms(mood: string, prop: string) {
    const poses = ARMS[mood] || ARMS.idle;
    this.arms.forEach((a, i) => {
      if (!a.shoulder) {
        const cap = (len: number) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(AR, len, 8, 14), this.hand); m.position.y = -len / 2; return m; };
        a.shoulder = new THREE.Group();
        a.shoulder.add(cap(L1));
        a.elbow = new THREE.Group();
        a.elbow.position.y = -L1;
        a.elbow.add(cap(L2));
        a.handMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), this.hand);
        a.handMesh.position.y = -L2 - 0.03;
        a.elbow.add(a.handMesh);
        a.shoulder.add(a.elbow);
        a.group.add(a.shoulder);
        a.j = null; // spring state, set on the first frame
      }
      let pose = poses[i];
      if (a.side === 1 && prop !== 'none' && mood !== 'happy') pose = HOLD;
      a.pose = pose;
      a.end = true;
    });
  }

  // Move the arms toward their targets with a soft spring, so they swing and settle.
  driveArms(t: number, P: Pose, still: boolean, wave: boolean, hopV: number, live = 1) {
    const dt = Math.min(Math.max(t - (this.armT ?? t), 0), 1 / 30);
    this.armT = t;
    this.arms.forEach((a, i) => {
      if (!a.shoulder || !a.elbow || !a.pose) return;
      const { side } = a;
      const free = i ? 0 : P.free;
      const pose = { a: lerp(a.pose.a, IDLE.a, free), f: lerp(a.pose.f, IDLE.f, free), e: lerp(a.pose.e, IDLE.e, free) };
      // An arm already up (happy) comes down to rest while a move raises it:
      // on top of the raised pose it would swing on into his body
      const base = P.aZ[i] ? pose.a + Math.min(0, IDLE.a - pose.a) * P.rest : pose.a;
      const lift = Math.min(Math.abs(P.aZ[i]) / 2.2, 1);
      const tgt: Record<string, number> = {
        z: side * base + P.aZ[i],
        y: side * P.aX[i],
        x: -pose.f,
        e: pose.e + lift * 0.35,
      };
      if (!still) {
        const ph = t * 1.7 + i * 1.3;
        tgt.z += side * Math.sin(ph) * 0.05 * live;
        tgt.e += Math.sin(ph + 0.8) * 0.07 * live;
        tgt.z -= side * Math.max(-0.45, Math.min(0.45, hopV * 0.14)); // arms trail a hop
        if (wave) {
          const w = t * 6.5 + i * Math.PI;
          tgt.z += side * Math.sin(w) * 0.22 * live;
          tgt.e += Math.sin(w + 1.1) * 0.35 * live;
        }
      }
      let joints = a.j;
      if (!joints || still) {
        joints = a.j = {};
        for (const k in tgt) joints[k] = { v: tgt[k], s: 0 };
      } else {
        for (const k in tgt) {
          const j = joints[k];
          j.s += ((tgt[k] - j.v) * SPRING_K - j.s * SPRING_C) * dt;
          j.v += j.s * dt;
        }
      }
      a.shoulder.rotation.set(joints.x.v, joints.y.v, joints.z.v);
      a.elbow.rotation.x = -joints.e.v;
    });
    // The held note or check stays in the right hand.
    const r = this.arms[1];
    if (this.held.children.length && r.handMesh) {
      this.rig.updateMatrixWorld(true);
      const v = r.handMesh.getWorldPosition(new THREE.Vector3());
      this.held.parent!.worldToLocal(v);
      this.held.position.copy(v);
    }
  }

  setFace(mood: string) {
    const tube = (pts: number[][], r = 0.02) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z || 0))), 20, r, 8), this.inkMat);
    empty(this.mouth, this.inkMat);
    empty(this.brows, this.inkMat);
    if (mood === 'happy') {
      const s = new THREE.Shape();
      s.moveTo(-0.13, 0.03);
      s.quadraticCurveTo(0, 0.07, 0.13, 0.03);
      s.quadraticCurveTo(0.1, -0.2, 0, -0.2);
      s.quadraticCurveTo(-0.1, -0.2, -0.13, 0.03);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 16), new THREE.MeshPhysicalMaterial({ color: 0x5a1a2c, roughness: 0.4 }));
      const tongue = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), new THREE.MeshPhysicalMaterial({ color: 0xff6b7d, roughness: 0.5 }));
      tongue.scale.y = 0.6;
      tongue.position.set(0.01, -0.15, 0.002);
      this.mouth.add(m, tongue);
    } else if (mood === 'thinking') {
      const o = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.016, 10, 24), this.inkMat);
      o.position.set(0.05, -0.02, 0);
      this.mouth.add(o);
      this.brows.add(tube([[0.06, 0.24], [0.14, 0.27], [0.23, 0.25]], 0.018));
    } else if (mood === 'worried') {
      this.mouth.add(tube([[-0.1, -0.02], [-0.05, 0.02], [0, -0.02], [0.05, 0.02], [0.1, -0.02]], 0.017));
      this.brows.add(tube([[-0.24, 0.22], [-0.15, 0.24], [-0.06, 0.29]], 0.018));
      this.brows.add(tube([[0.24, 0.22], [0.15, 0.24], [0.06, 0.29]], 0.018));
    } else {
      this.mouth.add(tube([[-0.11, 0.03], [-0.05, -0.04], [0.05, -0.04], [0.11, 0.03]], 0.02));
    }
  }

  setHeld(prop: string) {
    empty(this.held);
    const hand = this.arms[1].end;
    if (!hand || prop === 'none') return;
    const g = new THREE.Group();
    if (prop === 'note') {
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.02), this.mat({ color: 0xfff27a, roughness: 0.6 })));
      [0.1, 0, -0.1].forEach((y, i) => {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.3 - i * 0.06, 0.03, 0.01), this.mat({ color: 0xc9a900, roughness: 0.6 }));
        l.position.set(-0.04 - i * 0.03, y, 0.015);
        g.add(l);
      });
    } else if (prop === 'tape') {
      // A strip of see-through yellow tape, held at a tilt
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.2, 0.012), this.mat({ color: 0xffd23f, roughness: 0.35, clearcoat: 0.6, transparent: true, opacity: 0.9 }));
      tape.rotation.z = 0.32;
      g.add(tape);
    } else {
      const w = 0.25, r = 0.08, sq = new THREE.Shape();
      sq.moveTo(-w + r, -w); sq.lineTo(w - r, -w); sq.quadraticCurveTo(w, -w, w, -w + r); sq.lineTo(w, w - r); sq.quadraticCurveTo(w, w, w - r, w);
      sq.lineTo(-w + r, w); sq.quadraticCurveTo(-w, w, -w, w - r); sq.lineTo(-w, -w + r); sq.quadraticCurveTo(-w, -w, -w + r, -w);
      g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sq, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 3 }), this.mat({ color: 0xffffff, roughness: 0.3, clearcoat: 1 })));
      const chk = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.12, 0, 0.07), new THREE.Vector3(-0.04, -0.09, 0.07), new THREE.Vector3(0.14, 0.12, 0.07)], false, 'catmullrom', 0.1), 20, 0.03, 8), this.mat({ color: 0x17a36b, roughness: 0.3, clearcoat: 1 }));
      g.add(chk);
    }
    g.position.set(0.12, 0.12, 0.02);
    g.rotation.z = -0.12;
    this.held.add(g);
  }

  sync() {
    const d = this.canvas.dataset;
    const s = this.state;
    const look = d.look || 'toy';
    if (look !== s.look) { this.build(look); s.look = look; }
    const mood = d.mood || 'idle', prop = d.prop || 'none';
    // He takes over from his picture: his first frame starts in its pose
    if (!s.mood) this.pose = { ry: STILL.turn(mood), rz: -STILL.lean(mood), rx: 0, hop: 0 };
    if (mood !== s.mood || prop !== s.prop) {
      s.mood = mood; s.prop = prop;
      this.setArms(mood, prop); this.setFace(mood); this.setHeld(prop);
      this.dots.visible = mood === 'thinking';
      this.drop.visible = mood === 'worried';
      s.moodAt = this.now();
      s.wakeAt = s.moodAt;
      this.drawn = 0;
    }
    const t = this.now();
    const was = [s.poke, s.act, s.st, s.key, s.stickers].join('|');
    if (d.follow === '0') { s.tx = 0; s.ty = 0; }
    if (d.poke !== undefined && d.poke !== s.poke) {
      if (s.poke !== null && d.poke !== '0') {
        const hf = s.acts.find((a) => a.name === 'highfive' && !a.slap);
        if (hf) { hf.slap = t; hf.dur = t - hf.t0 + 0.7; } else s.pokeAt = t;
      }
      s.poke = d.poke;
    }
    if ((d.act || '') !== s.act) {
      const name = (d.act || '').split(':')[0];
      if (s.act !== null && DUR[name]) this.startAct(name, t);
      s.act = d.act || '';
    }
    const st = d.state || '';
    if (st !== s.st) {
      if (s.st === 'sleep' && st !== 'sleep') this.startAct('wake', t);
      s.st = st;
    }
    if ((d.key || '') !== s.key) { if (s.key !== null) s.keyAt = t; s.key = d.key || ''; }
    if ((d.stickers || '') !== s.stickers) { setStickers(this, (d.stickers || '').split(',').filter(Boolean), s.stickers === null ? -10 : t); s.stickers = d.stickers || ''; }
    if ([s.poke, s.act, s.st, s.key, s.stickers].join('|') !== was) { s.wakeAt = t; this.drawn = 0; }
    const still = this.isStill();
    if (still !== this.still) {
      this.still = still;
      // A still shows him at rest: nothing to finish when he moves again
      if (still) this.drawn = 99;
      // A still is drawn at full sharpness, a moving view at 1.5x at most
      this.resize();
    } else if (still) this.paint(0, true);
    this.wake();
  }

  startAct(name: string, t: number) {
    const s = this.state;
    s.acts = s.acts.filter((a) => { if (a.face) this.setFace(s.mood); return false; });
    s.pokeAt = -10;
    // Confetti plays once for each approval, and he may wake off screen, so
    // these wait until he is seen
    s.acts.push({ name, t0: SEEN.includes(name) ? Infinity : t, dur: DUR[name] });
  }

  now() { return (performance.now() - this.t0) / 1000; }

  resize() {
    const w = this.canvas.clientWidth || 300, h = this.canvas.clientHeight || 400;
    // A moving view is capped at 1.5x to stay light; a still picture, or the
    // frame he stops on, is drawn at the screen's full sharpness
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(this.still || this.sharp ? dpr : Math.min(dpr, 1.5));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.still) this.paint(0, true);
    else if (!this.running) this.paint(this.now(), false);
  }

  // A new mood, move or state starts from the pose he was in, not in one
  // jump: the difference fades out over BLEND seconds
  carry(t: number, now: BodyPose, still: boolean): BodyPose {
    const s = this.state;
    const doing = [s.mood, s.prop, s.st, ...s.acts.filter((a) => !waiting(a)).map((a) => a.name)].join();
    // (moving again after a stop, or while coming to one, counts as new too)
    const again = this.stopped || this.live - this.wasLive > 0.05;
    if (this.running) this.stopped = false;
    this.wasLive = this.live;
    if (this.pose && !still && (doing !== this.doing || again)) {
      const p = this.pose;
      this.gap = { ry: short(p.ry - now.ry), rz: short(p.rz - now.rz), rx: p.rx - now.rx, hop: p.hop - now.hop, at: t };
    }
    this.doing = doing;
    const g = this.gap ?? { ry: 0, rz: 0, rx: 0, hop: 0, at: t - BLEND };
    const left = still ? 0 : 1 - smooth((t - g.at) / BLEND);
    this.pose = { ry: now.ry + g.ry * left, rz: now.rz + g.rz * left, rx: now.rx + g.rx * left, hop: Math.max(0, now.hop + g.hop * left) };
    return this.pose;
  }

  draw(t: number, still: boolean) {
    const s = this.state;
    const ease = (x: number) => 1 - Math.pow(1 - x, 3);
    let sway = 0, hop = 0, tilt = 0, sq = 0, spin = 0;
    if (!still) {
      // He moves for a few seconds after something happens, then settles and stops.
      if (!s.acts.every(waiting) || t - s.pokeAt < 1.1) s.wakeAt = t;
      const live = (this.live = Math.min(1, Math.max(0, 1 - (t - (s.wakeAt ?? 0) - FADE_AT) / 1.2)));
      const since = t - (s.moodAt || 0);
      const settle = Math.max(0.25, 1 - Math.max(0, since - 10) / 6);
      if (s.mood === 'idle') { sway = Math.sin(t * 1.4) * 0.38 * settle * live; hop = Math.max(0, Math.sin(t * 2.8)) * 0.03 * live; }
      if (s.mood === 'happy') {
        const ph = (since * 1.6) % 1; // from the floor
        hop = Math.sin(ph * Math.PI) * 0.35 * live;
        sq = (ph < 0.08 ? 0.12 * (1 - ph / 0.08) : ph > 0.92 ? 0.12 * ((ph - 0.92) / 0.08) : -0.04 * Math.sin(ph * Math.PI)) * live;
        sway = Math.sin(t * 1.2) * 0.2 * live;
      }
      if (s.mood === 'thinking') { tilt = 0.12 + Math.sin(t * 0.9) * 0.03 * settle * live; sway = -0.25 + Math.sin(t * 0.7) * 0.15 * settle * live; }
      // Worried: one short shake, then he holds still.
      if (s.mood === 'worried') { const shake = Math.max(0, 1 - since / 1.5) * live; tilt = Math.sin(t * 9) * 0.035 * shake; sway = Math.sin(t * 1.3) * 0.08 * live; }
      // Poke: squash, a jump with one full turn, and a squash on landing
      const p = t - s.pokeAt;
      if (p >= 0 && p < 1.1) {
        if (p < 0.12) sq = 0.2 * (p / 0.12);
        else if (p < 0.75) { const k = (p - 0.12) / 0.63; hop = Math.sin(k * Math.PI) * 0.55; sq = -0.12 * Math.sin(k * Math.PI); spin = ease(k) * Math.PI * 2; }
        else { const k = (p - 0.75) / 0.35; sq = 0.16 * Math.sin(k * Math.PI) * (1 - k * 0.5); }
        this.sparks.visible = p > 0.2 && p < 1.0;
        if (this.sparks.visible) {
          const k = (p - 0.2) / 0.8;
          this.sparks.children.forEach((m, i) => {
            m.position.copy(m.userData.dir).multiplyScalar(0.6 + k * 1.1).add(new THREE.Vector3(0, 2.1, 0.2));
            m.rotation.z = k * 3 + i;
            (m as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 1 - k;
          });
        }
      } else this.sparks.visible = false;
      // Look at the pointer
      s.gx += (s.tx - s.gx) * 0.08;
      s.gy += (s.ty - s.gy) * 0.08;
      if (t > s.blinkAt + 0.14) s.blinkAt = live > 0.5 ? t + 2.5 + Math.random() * 3 : 1e9;
      if (live > 0.5 && s.blinkAt === 1e9) s.blinkAt = t + 1;
    } else {
      // A still drawn in the middle of a move shows none of it
      s.acts.forEach((a) => { if (a.face) this.setFace(s.mood); });
      s.acts = [];
      s.pokeAt = -10;
      this.sparks.visible = false;
      hideFx(this);
      sway = STILL.turn(s.mood);
      tilt = STILL.lean(s.mood);
      s.gx = s.gy = 0;
    }
    const P: Pose = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, sq: 0, aZ: [0, 0], aX: [0, 0], eyeS: 1, eyesShut: false, look: null, noSway: false, rest: 0, flat: 0, free: 0 };
    // (a move that ran out while he was away is over: not one he was making)
    const moving = t - (this.armT ?? t) < 1 ? s.acts[0] : undefined;
    if (!still) applyActs(this, t, P);
    else { this.fx.stickers.children.forEach((m) => m.scale.setScalar(1)); if (s.st === 'sleep') { P.eyesShut = true; P.rz += 0.16; } }
    // After a move he eases straight to a stop, so a move stays within 5 s,
    // his jump on the page before the confetti too (FADE_AT). A mood that
    // came up during the move still plays in full
    if (moving && !s.acts.length) s.wakeAt = Math.max(t - FADE_AT, (s.moodAt ?? 0) > moving.t0 ? s.moodAt! : 0);
    // A move with jumps of its own, or his tip on the floor, has no happy hop
    hop *= 1 - P.flat;
    sq *= 1 - P.flat;
    if (P.noSway) sway = 0;
    const turn = (Number(this.canvas.dataset.turn) || 0) * Math.PI / 180;
    const at = this.carry(t, { ry: sway + P.ry, rz: -tilt + P.rz, rx: P.rx, hop: hop + P.py }, still);
    this.rig.rotation.set(at.rx, at.ry + spin + turn + s.gx * 0.35, at.rz);
    hop = at.hop;
    this.rig.position.set(P.px, hop, P.pz);
    sq += P.sq;
    this.rig.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    this.shadow.scale.setScalar(1 - Math.min(hop, 1) * 0.45);
    this.shadow.material.opacity = 1 - Math.min(hop, 1) * 0.6;
    const look = P.look || (s.mood === 'thinking' ? [0.4, 0.5] : s.mood === 'worried' ? [-0.2, -0.1] : [s.gx, -s.gy]);
    this.lids.visible = P.eyesShut && (s.st === 'sleep' || s.acts.some((a) => a.name === 'wake'));
    this.eyes.forEach(({ eye, pupil }) => {
      eye.visible = !this.lids.visible;
      pupil.position.x = look[0] * 0.04;
      pupil.position.y = look[1] * 0.04;
      // (not while he comes to a stop: he would stay with his eyes shut)
      const blink = !still && this.live > 0.5 && t >= s.blinkAt && t < s.blinkAt + 0.14;
      eye.scale.set(P.eyeS, (blink || P.eyesShut ? 0.12 : 1) * P.eyeS, 1);
    });
    // (not in a dance: he swings them out of his canvas)
    this.dots.visible = s.mood === 'thinking' && !s.acts.some((a) => a.name === 'dance');
    if (!still && this.dots.visible) this.dots.children.forEach((d, i) => { d.position.y = [2.72, 2.93, 3.16][i] + Math.sin(t * 3 + i) * 0.04 * this.live; });
    if (!still && this.drop.visible) this.drop.position.y = 1.62 - ((t * 0.35) % 1) * 0.12 * this.live;
    const wave = s.mood === 'happy' && !still && !s.acts.length;
    const hopV = still ? 0 : (hop - (this.lastHop ?? hop)) / Math.max(t - (this.armT ?? t), 1 / 120);
    this.lastHop = hop;
    this.driveArms(t, P, still, wave, hopV, still ? 0 : this.live);
    this.shadow.visible = this.canvas.dataset.shadow !== '0';
    this.shadow.position.x = P.px;
    this.shadow.position.z = P.pz;
    this.renderer.render(this.scene, this.camera);
  }

  loop() {
    const t = this.now();
    const s = this.state;
    // Back after a gap with a move unfinished, or a change he hasn't shown
    // (hidden tab, scrolled away): carry on from where he was. Here, not in
    // wake(): a hidden tab holds back a frame already asked for, so when he
    // comes back this frame runs and wake() isn't needed. A gap, so a move
    // that simply reaches its end still settles.
    const gap = t - (s.wakeAt ?? 0) - this.drawn;
    if (t - (s.wakeAt ?? 0) > SETTLED && this.drawn < SETTLED && gap > 1) s.wakeAt = t - this.drawn;
    // Settled, still, hidden or gone: keep the last frame and stop asking for
    // frames until something happens (wake)
    const settled = t - (s.wakeAt ?? 0) > SETTLED;
    if (this.dead || this.still || !this.onScreen || document.hidden || settled) {
      this.running = false;
      this.stopped = true;
      if (settled) {
        this.drawn = 99;
        if (!this.dead && !this.still && !this.sharp && window.devicePixelRatio > 1.5) {
          this.sharp = true;
          this.resize();
        }
      }
      return;
    }
    if (this.sharp) {
      this.sharp = false;
      this.resize();
    }
    this.paint(t, false);
    this.drawn = t - (this.state.wakeAt ?? 0);
    requestAnimationFrame(this.loop);
  }

  // He left the page: let go of everything, the WebGL context included
  dispose() {
    this.dead = true;
    window.removeEventListener('pointermove', this.onPointer);
    if (this.mq && this.mq.removeEventListener) this.mq.removeEventListener('change', this.onMq);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    document.removeEventListener('visibilitychange', this.onVis);
    window.removeEventListener('resize', this.onWindow);
    this.ro?.disconnect();
    this.mo?.disconnect();
    this.io?.disconnect();
    this.scene?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of [m.material].flat()) {
        const map = (mat as THREE.MeshBasicMaterial).map;
        if (map) map.dispose();
        mat.dispose();
      }
    });
    this.scene?.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
