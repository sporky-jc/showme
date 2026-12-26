// Reactions that help a kid keep writing. Each plays once (data-act =
// "name:count"); "sleep" and "typing" are states (data-state).
import * as THREE from 'three';
import type { Scribbles3D } from './model';

// The pose a frame builds up: each running reaction adds to it
export type Pose = {
  px: number; py: number; pz: number; rx: number; ry: number; rz: number; sq: number;
  aZ: number[]; aX: number[]; eyeS: number; eyesShut: boolean; look: number[] | null; noSway: boolean;
  // 0 to 1: how far a raised arm that this move lifts comes down to rest
  // first, and how much of the happy hop is held back
  rest: number; flat: number;
  // 0 to 1: how far his free arm leaves his mood's pose (a hand on his chin)
  // to hang by his side, so a move can use it
  free: number;
};
export type Act = { name: string; t0: number; dur: number; face?: boolean | 'done'; slap?: number };
export type Fx = {
  wisps: THREE.Group; arcs: THREE.Group; mag: THREE.Group; bulb: THREE.Group; bulbMat: THREE.MeshPhysicalMaterial;
  zzz: THREE.Group; ask: THREE.Group; plane: THREE.Mesh; confetti: THREE.Group; shavings: THREE.Group;
  crumbs: THREE.Group; trailCurve: THREE.CatmullRomCurve3; trail: PhysMesh; trailCount: number;
  burst: THREE.Group; burstMat: THREE.MeshPhysicalMaterial; stickers: THREE.Group; cloud: THREE.Group;
};
type PhysMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
// A part of an effect, which is always a mesh with its own material
const mesh = (o: THREE.Object3D) => o as PhysMesh;

export const DUR: Record<string, number> = {
  smell: 2.0, hear: 2.0, see: 2.0, taste: 1.8, feel: 2.4, shrug: 2.2, idea: 2.6,
  scribble: 3.0, plane: 2.0, cheer: 2.6, dance: 2.8, sharpen: 2.4, erase: 3.0,
  highfive: 3.2, wake: 2.4, nod: 0.35,
};
export const SENSE_COLORS: Record<string, number> = { see: 0xffc93c, hear: 0x7fd3ff, feel: 0xff9fb0, smell: 0x6fe0d3, taste: 0xffb36b };
const PALETTE = [0xffc93c, 0x7fd3ff, 0xff9fb0, 0x6fe0d3, 0xffb36b, 0x7a5cff, 0xff6b5b];
// Moves that raise an arm
const LIFTS = ['hear', 'see', 'idea', 'plane', 'cheer', 'dance', 'highfive'];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const bell = (k: number) => Math.sin(clamp(k) * Math.PI);
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
// Slow at both ends
export const smooth = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c); };
// Up in the first part, held, down in the last part
const env = (k: number, a = 0.2, b = 0.8) => (k < a ? ease(k / a) : k > b ? ease((1 - k) / (1 - b)) : 1);
const elastic = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1);

function phys(o: THREE.MeshPhysicalMaterialParameters) { return new THREE.MeshPhysicalMaterial(o); }

function stickerTexture(sense: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  // Safari before 16 has no roundRect: square corners there
  const roundRect = (x: number, y: number, w: number, h: number, r: number) =>
    'roundRect' in CanvasRenderingContext2D.prototype ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h);
  const col = '#' + SENSE_COLORS[sense].toString(16).padStart(6, '0');
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  g.fillStyle = col; g.beginPath(); g.arc(128, 128, 92, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#20304a'; g.fillStyle = '#20304a'; g.lineWidth = 14; g.lineCap = 'round'; g.lineJoin = 'round';
  if (sense === 'see') {
    g.beginPath(); g.moveTo(52, 128); g.quadraticCurveTo(128, 50, 204, 128); g.quadraticCurveTo(128, 206, 52, 128); g.stroke();
    g.beginPath(); g.arc(128, 128, 24, 0, Math.PI * 2); g.fill();
  } else if (sense === 'hear') {
    g.beginPath(); g.arc(132, 110, 46, Math.PI * 0.95, Math.PI * 2.25); g.quadraticCurveTo(160, 160, 132, 176); g.quadraticCurveTo(108, 196, 96, 172); g.stroke();
    g.beginPath(); g.arc(132, 112, 16, Math.PI, Math.PI * 2.1); g.stroke();
  } else if (sense === 'smell') {
    [80, 128, 176].forEach((x) => { g.beginPath(); g.moveTo(x, 196); g.bezierCurveTo(x - 30, 160, x + 30, 120, x, 64); g.stroke(); });
  } else if (sense === 'taste') {
    g.beginPath(); g.arc(128, 104, 64, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    g.fillStyle = '#ff6b7d'; g.beginPath(); g.ellipse(128, 176, 30, 26, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(128, 160); g.lineTo(128, 192); g.stroke();
  } else {
    g.beginPath(); roundRect(86, 118, 88, 82, 30); g.fill();
    [92, 116, 140, 164].forEach((x, i) => { g.beginPath(); roundRect(x - 2, 56 + Math.abs(i - 1.5) * 12, 22, 80, 11); g.fill(); });
    g.beginPath(); roundRect(56, 120, 46, 22, 11); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildFx(self: Scribbles3D) {
  const fx = {} as Fx;
  self.fx = fx;
  const body = self.body, root = self.root, rig = self.rig;
  // Smell: scent puffs drifting toward his face
  fx.wisps = new THREE.Group();
  // Each fades by itself
  for (let i = 0; i < 5; i++) fx.wisps.add(new THREE.Mesh(new THREE.SphereGeometry(0.06 + (i % 3) * 0.02, 16, 12), phys({ color: SENSE_COLORS.smell, roughness: 0.3, clearcoat: 1, transparent: true })));
  body.add(fx.wisps);
  // Hear: sound rings at his side
  fx.arcs = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.22 + i * 0.16, 0.03, 10, 32, Math.PI * 0.7), phys({ color: SENSE_COLORS.hear, roughness: 0.2, clearcoat: 1, transparent: true }));
    m.rotation.z = -Math.PI * 0.35;
    fx.arcs.add(m);
  }
  fx.arcs.position.set(0.72, 1.45, 0.15);
  body.add(fx.arcs);
  // See: a magnifying glass
  fx.mag = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 14, 40), phys({ color: 0x7a5cff, roughness: 0.25, clearcoat: 1 }));
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.19, 32), phys({ color: 0xe6f7ff, roughness: 0, transparent: true, opacity: 0.35 }));
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.34, 16), phys({ color: 0x7a5cff, roughness: 0.25, clearcoat: 1 }));
  handle.position.set(0.17, -0.3, 0); handle.rotation.z = 0.55;
  fx.mag.add(ring, glass, handle);
  fx.mag.position.set(0.17, 1.32, 0.72);
  body.add(fx.mag);
  // Feel: a soft little cloud he pats
  fx.cloud = new THREE.Group();
  const cloudMat = phys({ color: 0xffb3c1, roughness: 0.9, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.5 });
  [[0, 0.02, 0, 0.27], [-0.26, -0.05, 0.02, 0.2], [0.25, -0.05, 0.02, 0.21], [-0.12, 0.12, 0.05, 0.2], [0.13, 0.1, 0.08, 0.2], [0, -0.1, 0.14, 0.2]].forEach(([x, y, z, r]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), cloudMat);
    puff.position.set(x, y + 0.3, z);
    fx.cloud.add(puff);
  });
  fx.cloud.position.set(-0.98, 0.78, 0.3);
  root.add(fx.cloud);
  // Idea: a light bulb
  fx.bulb = new THREE.Group();
  const bulbMat = phys({ color: 0xfff6b0, emissive: 0xffd23c, emissiveIntensity: 0.8, roughness: 0.1, clearcoat: 1 });
  const glob = new THREE.Mesh(new THREE.SphereGeometry(0.24, 32, 24), bulbMat);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.16, 20), phys({ color: 0xc7d0da, metalness: 1, roughness: 0.3 }));
  base.position.y = -0.27;
  fx.bulb.add(glob, base);
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.1 + (i / 6) * Math.PI * 1.2;
    const ray = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.12, 4, 8), phys({ color: 0xffc93c, roughness: 0.3 }));
    ray.position.set(Math.cos(a) * 0.42, Math.sin(a) * 0.42 + 0.02, 0);
    ray.rotation.z = a - Math.PI / 2;
    fx.bulb.add(ray);
  }
  fx.bulb.position.set(-0.15, 2.83, 0.2);
  fx.bulbMat = bulbMat;
  body.add(fx.bulb);
  // Sleep: Z Z Z
  fx.zzz = new THREE.Group();
  const zMat = phys({ color: 0x7a5cff, roughness: 0.25, clearcoat: 1, transparent: true });
  for (let i = 0; i < 3; i++) {
    const p = new THREE.CurvePath<THREE.Vector3>();
    const v = (x: number, y: number) => new THREE.Vector3(x, y, 0);
    p.add(new THREE.LineCurve3(v(-0.1, 0.1), v(0.1, 0.1)));
    p.add(new THREE.LineCurve3(v(0.1, 0.1), v(-0.1, -0.1)));
    p.add(new THREE.LineCurve3(v(-0.1, -0.1), v(0.1, -0.1)));
    // Each fades by itself, so there is always one to see
    fx.zzz.add(new THREE.Mesh(new THREE.TubeGeometry(p, 30, 0.025, 8), zMat.clone()));
  }
  body.add(fx.zzz);
  // A question mark over his head
  fx.ask = new THREE.Group();
  const qMat = phys({ color: 0x7a5cff, roughness: 0.2, clearcoat: 1 });
  const qc = new THREE.CatmullRomCurve3([[-0.14, 0.18], [-0.08, 0.3], [0.08, 0.3], [0.15, 0.17], [0.05, 0.04], [0, -0.06], [0, -0.12]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  fx.ask.add(new THREE.Mesh(new THREE.TubeGeometry(qc, 40, 0.045, 10), qMat));
  const qd = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), qMat);
  qd.position.y = -0.27;
  fx.ask.add(qd);
  fx.ask.position.set(0.15, 2.95, 0.2);
  body.add(fx.ask);
  // Send: a paper plane
  const pg = new THREE.BufferGeometry();
  const V = [0.36, 0, 0, -0.24, 0.02, 0.26, -0.24, -0.09, 0, 0.36, 0, 0, -0.24, -0.09, 0, -0.24, 0.02, -0.26];
  pg.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
  pg.computeVertexNormals();
  fx.plane = new THREE.Mesh(pg, phys({ color: 0xfff27a, roughness: 0.55, side: THREE.DoubleSide }));
  fx.plane.scale.setScalar(1.5);
  root.add(fx.plane);
  // Cheer: confetti
  fx.confetti = new THREE.Group();
  for (let i = 0; i < 46; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.15), phys({ color: PALETTE[i % PALETTE.length], roughness: 0.5, side: THREE.DoubleSide }));
    m.userData = { x: (Math.random() - 0.5) * 3.6, y: 4.4 + Math.random() * 1.6, z: (Math.random() - 0.5) * 1.5, s: 0.6 + Math.random() * 0.8, r: Math.random() * 6 };
    fx.confetti.add(m);
  }
  root.add(fx.confetti);
  // Sharpen: wood curls
  fx.shavings = new THREE.Group();
  const woodMat = phys({ color: 0xe8bd85, roughness: 0.7, side: THREE.DoubleSide });
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 16, Math.PI * 1.3), i % 3 ? woodMat : phys({ color: 0xffb800, roughness: 0.4 }));
    m.userData.dir = new THREE.Vector3(Math.cos(i * 0.52), 0.4 + (i % 4) * 0.25, Math.sin(i * 0.52)).normalize();
    fx.shavings.add(m);
  }
  root.add(fx.shavings);
  // Erase: rubber crumbs
  fx.crumbs = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.04), phys({ color: 0xff8fa6, roughness: 0.8 }));
    m.userData.dir = new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.2)).normalize();
    fx.crumbs.add(m);
  }
  root.add(fx.crumbs);
  // Scribble: the line he draws on the floor with his own tip
  const pts = [];
  for (let i = 0; i <= 60; i++) { const x = 0.15 + (i / 60) * 0.85; pts.push(new THREE.Vector3(x, 0.02, 0.6 + Math.sin(x * 11) * 0.12)); }
  fx.trailCurve = new THREE.CatmullRomCurve3(pts);
  fx.trail = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>(new THREE.TubeGeometry(fx.trailCurve, 120, 0.028, 8), phys({ color: 0x20304a, roughness: 0.4, transparent: true }));
  fx.trailCount = fx.trail.geometry.index!.count;
  root.add(fx.trail);
  // Burst of stars, in a sense's color
  fx.burst = new THREE.Group();
  const burstMat = phys({ color: 0xffc93c, roughness: 0.3, clearcoat: 1, transparent: true });
  fx.burstMat = burstMat;
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Shape();
    for (let k = 0; k < 10; k++) { const rad = k % 2 ? 0.045 : 0.11, a = (k / 10) * Math.PI * 2; if (k) s.lineTo(Math.sin(a) * rad, Math.cos(a) * rad); else s.moveTo(0, rad); }
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), burstMat);
    const a = (i / 8) * Math.PI * 2;
    m.userData.dir = new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.8 + 0.2, 0.3).normalize();
    fx.burst.add(m);
  }
  rig.add(fx.burst);
  // Stickers he has earned
  fx.stickers = new THREE.Group();
  body.add(fx.stickers);
  hideFx(self);
}

// Takes out what was drawn there and lets go of its memory (all but `keep`,
// which other parts share)
export function empty(group: THREE.Group, keep?: THREE.Material) {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    const mat = m.material as THREE.MeshPhysicalMaterial;
    if (mat === keep) return;
    mat.map?.dispose();
    mat.dispose();
  });
  group.clear();
}

export function hideFx(self: Scribbles3D) {
  const f = self.fx;
  [f.wisps, f.arcs, f.mag, f.bulb, f.ask, f.zzz, f.plane, f.confetti, f.shavings, f.crumbs, f.trail, f.burst, f.cloud].forEach((g) => { g.visible = false; });
}

const SLOTS = [
  // The first two on his front, where they show best; the rest on his sides
  { ang: 0, y: 0.6 }, { ang: 0, y: 0.26 }, { ang: -60, y: 0.48 }, { ang: 60, y: 0.48 }, { ang: 60, y: 0.16 },
];
export function setStickers(self: Scribbles3D, list: string[], t: number) {
  const all = self.fx.stickers;
  // The ones he wears stay the same objects: only new ones are made
  const worn = new Map(all.children.map((m) => [m.userData.sense as string, m]));
  const A = self.A + 0.035;
  list.filter((s) => SENSE_COLORS[s]).slice(0, 5).forEach((sense, i) => {
    const slot = SLOTS[i];
    const ang = (slot.ang * Math.PI) / 180;
    let m = worn.get(sense);
    worn.delete(sense);
    if (!m) {
      m = new THREE.Mesh(new THREE.CircleGeometry(0.17, 40), phys({ map: stickerTexture(sense), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true }));
      m.userData = { sense, popAt: t };
      all.add(m);
    }
    m.position.set(Math.sin(ang) * A, slot.y, Math.cos(ang) * A);
    m.rotation.set(0, ang, (i % 2 ? -1 : 1) * 0.18);
  });
  // The rest are gone
  const off = new THREE.Group();
  worn.forEach((m) => off.add(m));
  empty(off);
}

function burst(f: Fx, color: number, k: number) {
  f.burst.visible = k > 0 && k < 1;
  if (!f.burst.visible) return;
  f.burstMat.color.setHex(color);
  f.burstMat.opacity = 1 - k;
  f.burst.children.forEach((m, i) => {
    m.position.copy(m.userData.dir).multiplyScalar(0.5 + ease(k) * 1.1).add(new THREE.Vector3(0, 2.2, 0.3));
    m.rotation.z = k * 4 + i;
  });
}

// Adds each running reaction to the pose P. Returns nothing; ends finished ones.
export function applyActs(self: Scribbles3D, t: number, P: Pose) {
  const f = self.fx, s = self.state;
  hideFx(self);
  // Stickers pop on when earned
  f.stickers.children.forEach((m) => { const k = (t - m.userData.popAt) / 0.6; m.scale.setScalar(k >= 1 || k < 0 ? 1 : elastic(k)); });
  if (s.st === 'sleep') {
    P.eyesShut = true; P.rz += 0.16; P.sq += Math.sin(t * 1.6) * 0.025 * (self.live ?? 1); P.noSway = true; P.look = [0, -0.5];
    f.zzz.visible = true;
    f.zzz.children.forEach((z, i) => {
      const k = ((t * 0.35 + i / 3) % 1);
      // Beside his eraser: any higher and his canvas cuts them off
      z.position.set(0.72 + k * 0.5, 2.1 + k * 0.75, 0.2);
      z.scale.setScalar(0.7 + k * 0.7);
      mesh(z).material.opacity = Math.sin(k * Math.PI);
    });
  }
  if (s.st === 'typing') {
    P.look = [-0.35, 0.55]; P.rz += 0.05; P.noSway = true;
    const kk = (t - (s.keyAt ?? -10)) / DUR.nod;
    if (kk >= 0 && kk < 1) P.rx += 0.07 * bell(kk);
  }
  s.acts = s.acts.filter((a) => {
    // The cheer and the stretch wait for the first frame he really draws with
    // half of him in view, so they aren't over before he scrolls into view or
    // the tab comes back (startAct)
    if (a.t0 === Infinity) { if (!self.running || !self.seen) return true; a.t0 = t; }
    const k = (t - a.t0) / a.dur;
    if (k >= 1) { if (a.face) self.setFace(s.mood); return false; }
    const e = env(k);
    if (LIFTS.includes(a.name)) P.rest = Math.max(P.rest, e);
    switch (a.name) {
      case 'smell': {
        P.py += 0.14 * bell(k); P.rz += 0.1 * bell(k); P.eyesShut = k > 0.3 && k < 0.75; P.look = [-0.6, 0.2];
        f.wisps.visible = true;
        f.wisps.children.forEach((m, i) => {
          // One after another, up to his mouth
          const q = clamp(k * 1.9 - i * 0.2);
          m.position.set(-1.2 + q * 1.15, 0.45 + q * 0.55 + Math.sin(q * 7) * 0.12, 0.95 - q * 0.25);
          mesh(m).material.opacity = clamp(q * 5) * clamp((1 - q) * 5);
        });
        burst(f, SENSE_COLORS.smell, (k - 0.55) / 0.45);
        break;
      }
      case 'hear': {
        P.aZ[1] += 2.1 * e; P.aX[1] -= 0.35 * e; P.rz -= 0.14 * e; P.look = [0.9, 0.1];
        f.arcs.visible = true;
        f.arcs.children.forEach((m, i) => {
          const q = ((k * 2.2 + i * 0.33) % 1);
          m.scale.setScalar(0.6 + q * 0.8);
          mesh(m).material.opacity = bell(q) * e;
        });
        break;
      }
      case 'see': {
        P.eyeS *= 1 + 0.3 * e; P.py += 0.1 * bell(k); P.look = [0.3, 0];
        f.mag.visible = true; f.mag.scale.setScalar(Math.max(0.001, k < 0.3 ? elastic(k / 0.3) : e));
        P.aZ[1] += 1.2 * e; P.aX[1] -= 0.8 * e;
        burst(f, SENSE_COLORS.see, (k - 0.35) / 0.6);
        break;
      }
      case 'taste': {
        if (!a.face) { self.setFace('happy'); a.face = true; }
        P.py += 0.08 * Math.abs(Math.sin(k * Math.PI * 3)); P.rz += 0.07 * Math.sin(k * Math.PI * 3); P.eyesShut = k > 0.2 && k < 0.7;
        burst(f, SENSE_COLORS.taste, (k - 0.2) / 0.7);
        break;
      }
      case 'feel': {
        // Pats a soft cloud beside him: it squashes under his hand
        const pat = k > 0.18 && k < 0.82 ? Math.pow(Math.sin(((k - 0.18) / 0.64) * Math.PI * 3), 2) : 0;
        if (!a.face) { self.setFace('happy'); a.face = true; }
        P.flat = e; P.free = e;
        P.px += 0.16 * e;
        P.aZ[0] -= (0.9 - pat * 0.4) * e; P.aX[0] += 0.4 * e;
        P.rz += (0.13 + pat * 0.03) * e; P.ry -= 0.12 * e; P.noSway = true;
        P.look = [-0.8, -0.8]; P.eyesShut = k > 0.45 && k < 0.78;
        f.cloud.visible = true;
        const size = k < 0.18 ? elastic(k / 0.18) : k > 0.88 ? ease((1 - k) / 0.12) : 1;
        f.cloud.scale.set(size * (1 + pat * 0.14), size * (1 - pat * 0.28), size * (1 + pat * 0.14));
        burst(f, SENSE_COLORS.feel, (k - 0.35) / 0.6);
        break;
      }
      case 'shrug': {
        // A telling word: he can't picture it yet
        const e2 = env(k, 0.15, 0.85);
        P.aZ[0] -= 0.9 * e2; P.aZ[1] += 0.9 * e2; P.aX[0] -= 0.5 * e2; P.aX[1] -= 0.5 * e2;
        P.rz += 0.12 * Math.sin(k * Math.PI * 2) * e2; P.py += 0.05 * bell(k);
        P.look = [Math.sin(k * Math.PI * 3) * 0.8, 0.2];
        f.ask.visible = true;
        f.ask.scale.setScalar(Math.max(0.001, k < 0.25 ? elastic(k / 0.25) : e2));
        f.ask.rotation.z = Math.sin(t * 3) * 0.12;
        break;
      }
      case 'idea': {
        f.bulb.visible = true;
        // (small enough for its rays to fit his canvas)
        const sc = 0.82 * (k < 0.3 ? elastic(k / 0.3) : k > 0.85 ? ease((1 - k) / 0.15) : 1);
        f.bulb.scale.setScalar(Math.max(0.001, sc));
        f.bulb.rotation.z = Math.sin(t * 4) * 0.08;
        f.bulbMat.emissiveIntensity = 0.6 + 0.6 * Math.abs(Math.sin(t * 6));
        P.py += 0.08 * bell(Math.min(k * 2.5, 1)); P.eyeS *= 1 + 0.15 * e; P.look = [0, 1]; P.flat = e;
        P.aZ[1] += 2.4 * e;
        break;
      }
      case 'scribble': {
        const tin = smooth(k / 0.15), tout = smooth((1 - k) / 0.15);
        const lean = Math.min(tin, tout);
        const w = clamp((k - 0.15) / 0.7);
        const p = f.trailCurve.getPoint(w);
        const start = f.trailCurve.getPoint(0);
        P.px += k < 0.15 ? start.x * tin : k > 0.85 ? p.x * tout : p.x;
        P.pz += (k < 0.15 ? start.z * tin : k > 0.85 ? p.z * tout : p.z);
        P.rz += 0.32 * lean; P.rx += 0.2 * lean; P.look = [0.5, -0.9]; P.noSway = true; P.flat = lean;
        f.trail.visible = true;
        f.trail.geometry.setDrawRange(0, Math.floor((f.trailCount / 3) * w) * 3);
        f.trail.material.opacity = k > 0.85 ? tout : 1;
        break;
      }
      case 'plane': {
        P.aZ[1] += k < 0.3 ? 2.4 * ease(k / 0.3) : 2.4 * (1 - ease((k - 0.3) / 0.15)); P.rz -= 0.12 * bell(k);
        if (k > 0.3) {
          const q = (k - 0.3) / 0.7;
          const a = new THREE.Vector3(0.8, 2.0, 0.6), b = new THREE.Vector3(0.7, 3.2, 1.8), c = new THREE.Vector3(2.4, 3.5, 0.6);
          const pos = new THREE.QuadraticBezierCurve3(a, b, c);
          f.plane.visible = true;
          f.plane.position.copy(pos.getPoint(q));
          f.plane.rotation.set(0.9 + Math.sin(q * 6) * 0.15, -0.35, 0.35 - q * 0.5);
        }
        break;
      }
      case 'cheer': {
        P.py += Math.abs(Math.sin(k * Math.PI * 3)) * 0.4 * e; P.aZ[0] -= 2.5 * e; P.aZ[1] += 2.5 * e; P.flat = e;
        f.confetti.visible = true;
        f.confetti.children.forEach((m) => {
          const u = m.userData;
          m.position.set(u.x + Math.sin(t * 2 + u.r) * 0.15, u.y - k * 5.5 * u.s, u.z);
          m.rotation.set(t * 3 * u.s + u.r, t * 2 + u.r, u.r);
        });
        break;
      }
      case 'dance': {
        const ph = k * 4;
        P.px += Math.sin(ph * Math.PI) * 0.28; P.rz += Math.sin(ph * Math.PI) * 0.2;
        P.py += Math.abs(Math.sin(ph * Math.PI)) * 0.28;
        P.aZ[0] -= (1.4 + Math.sin(ph * Math.PI * 2) * 0.8) * e; P.aZ[1] += (1.4 - Math.sin(ph * Math.PI * 2) * 0.8) * e;
        if (k > 0.75) P.ry += ease((k - 0.75) / 0.25) * Math.PI * 2;
        break;
      }
      case 'sharpen': {
        P.ry += ease(k) * Math.PI * 10; P.sq += 0.06 * bell(k); P.py += 0.08 * bell(k); P.eyesShut = k > 0.1 && k < 0.8;
        f.shavings.visible = k > 0.1 && k < 0.95;
        f.shavings.children.forEach((m, i) => {
          const q = clamp((k - 0.1 - (i % 4) * 0.05) / 0.7);
          m.position.copy(m.userData.dir).multiplyScalar(q * 1.3).add(new THREE.Vector3(0, 0.35 - q * q * 0.6 + q * 0.5, 0));
          m.rotation.set(q * 8 + i, q * 6, i);
          m.visible = q > 0 && q < 1;
        });
        burst(f, 0xffc93c, (k - 0.78) / 0.22);
        break;
      }
      case 'erase': {
        const fl = k < 0.2 ? ease(k / 0.2) : k > 0.8 ? ease((1 - k) / 0.2) : 1;
        P.rz += Math.PI * fl; P.py += self.height * fl + Math.sin(fl * Math.PI) * 0.6; P.noSway = true;
        const rub = k > 0.22 && k < 0.78 ? Math.sin(((k - 0.22) / 0.56) * Math.PI * 7) : 0;
        P.px += rub * 0.3;
        f.crumbs.visible = k > 0.25 && k < 0.95;
        f.crumbs.children.forEach((m, i) => {
          const q = ((k - 0.25) * 2.5 + i * 0.13) % 1;
          m.position.set(P.px + m.userData.dir.x * q * 0.7, 0.03 + Math.sin(q * Math.PI) * 0.2, 0.2 + m.userData.dir.z * q * 0.5);
          m.rotation.set(q * 6, i, q * 4);
        });
        break;
      }
      case 'highfive': {
        const up = a.slap ? clamp(1 - (t - a.slap) / 0.5) : e;
        P.aZ[1] += 2.2 * up; P.aX[1] -= 0.45 * up; P.ry -= 0.3 * up; P.look = [0.2, 0.3];
        if (!a.slap) P.aZ[1] += Math.sin(t * 9) * 0.08 * e;
        if (a.slap) { const q = (t - a.slap) / 0.6; burst(f, 0xffc93c, q); P.sq += 0.15 * bell(q); P.py += 0.2 * bell(q); }
        break;
      }
      case 'wake': {
        if (!a.face) { self.setFace('thinking'); a.face = true; }
        if (k > 0.5 && a.face === true) { self.setFace(s.mood); a.face = 'done'; }
        const st = bell(Math.min(1, k * 2));
        P.rest = st; P.sq -= 0.13 * st; P.aZ[0] -= 2.6 * st; P.aZ[1] += 2.6 * st; P.eyesShut = k < 0.35;
        if (k > 0.5) { P.py += Math.abs(Math.sin((k - 0.5) * Math.PI * 4)) * 0.3; }
        break;
      }
      default:
    }
    return true;
  });
}
