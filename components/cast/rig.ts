/* How a coin moves. A pose is a handful of numbers; the drawing is worked out from them, so a coin can
   go from any pose to any other from wherever it happens to be. Measures are in the 240 square of Head. */

import { MOUTHS, type Mouth } from "./Head";

export type Pose = {
  /** the body: up and down, leaning in degrees, squashed (1 is not) */
  y: number; lean: number; squash: number;
  /** feet and hands: where, and how the shoe is turned */
  lx: number; ly: number; lr: number; rx: number; ry: number; rr: number;
  lhx: number; lhy: number; rhx: number; rhy: number;
  /** eyelids: 0 open, 1 shut */
  lid: number;
};
export type Act = "stand" | "wave" | "run" | "jump" | "sit" | "hang" | "sleep" | "cheer" | "carry" | "tiptoe" | "shrug" | "point";

const GROUND = 292;
const REST: Pose = { y: 0, lean: 0, squash: 1, lx: 92, ly: GROUND, lr: 0, rx: 148, ry: GROUND, rr: 0, lhx: 12, lhy: 178, rhx: 228, rhy: 178, lid: 0 };
const sin = (t: number, per = 1, off = 0) => Math.sin(((t / per) + off) * Math.PI * 2);

/** One foot of a run: on the ground going back, then up and round to the front. */
function step(p: number, reach: number, lift: number): [number, number, number] {
  const k = ((p % 1) + 1) % 1;
  if (k < 0.42) { const s = k / 0.42; return [reach * (1 - 2 * s), 0, s < 0.2 ? -18 * (1 - s / 0.2) : s > 0.7 ? ((s - 0.7) / 0.3) * 42 : 0]; }
  const s = (k - 0.42) / 0.58, e = s * s * (3 - 2 * s);
  return [reach * (2 * e - 1), -lift * Math.sin(s * Math.PI) * (1 + 0.35 * (1 - s)), 42 * (1 - s) ** 2 - 18 * s * s];
}

/** What a coin is doing at a moment. `t` is the time, `phase` how many strides a run has taken. */
export function poseOf(act: Act, t: number, phase = 0, seed = 0): Pose {
  const breathe = sin(t + seed * 0.7, 2.6);
  const p = { ...REST, y: breathe * 1.6, squash: 1 - breathe * 0.008, lhy: 178 + breathe * 2.5, rhy: 178 + breathe * 2.5 };
  switch (act) {
    case "wave": return { ...p, rhx: 236 + sin(t, 0.62) * 17, rhy: 36 + Math.abs(sin(t, 0.62)) * 6, lean: -3 };
    case "run": {
      const [lx, ly, lr] = step(phase, 46, 40), [rx, ry, rr] = step(phase + 0.5, 46, 40), a = sin(phase);
      return { ...p, y: -7 - Math.abs(sin(phase, 1, 0.12)) * 13, lean: 11, squash: 1 + Math.abs(a) * 0.03, lx: 112 + lx, ly: GROUND + ly, lr, rx: 128 + rx, ry: GROUND + ry, rr, lhx: 20 - a * 44, lhy: 158 - Math.max(0, -a) * 40, rhx: 216 - a * 38, rhy: 152 - Math.max(0, -a) * 46 };
    }
    case "tiptoe": { const a = sin(phase); return { ...p, y: -6 - Math.abs(a) * 5, lx: 96 + a * 20, ly: GROUND - Math.max(0, sin(phase, 1, 0.25)) * 18, lr: 26, rx: 144 - a * 20, ry: GROUND - Math.max(0, -sin(phase, 1, 0.25)) * 18, rr: 26, lhx: 40, lhy: 150, rhx: 200, rhy: 150 }; }
    case "jump": return { ...p, y: -10, squash: 1.05, lx: 74, ly: 268, lr: 34, rx: 176, ry: 250, rr: -24, lhx: 4, lhy: 34, rhx: 238, rhy: 28 };
    case "cheer": return { ...p, y: -Math.abs(sin(t, 0.9)) * 26, squash: 1 + (Math.abs(sin(t, 0.9)) - 0.4) * 0.06, ly: GROUND - Math.abs(sin(t, 0.9)) * 22, ry: GROUND - Math.abs(sin(t, 0.9)) * 22, lhx: 6 + sin(t, 0.45) * 8, lhy: 26, rhx: 234 - sin(t, 0.45) * 8, rhy: 26 };
    case "carry": return { ...p, lhx: 62, lhy: 0, rhx: 178, rhy: 0 };
    case "sit": return { ...p, lx: 66 + sin(t, 2.2) * 5, ly: 262 + sin(t, 2.2) * 9, lr: -14 + sin(t, 2.2) * 12, rx: 174 + sin(t, 2.2, 0.4) * 5, ry: 262 + sin(t, 2.2, 0.4) * 9, rr: -14 + sin(t, 2.2, 0.4) * 12, lhx: 26, lhy: 204, rhx: 214, rhy: 204 };
    case "hang": return { ...p, y: 6 + breathe * 3, lean: sin(t + seed, 3.1) * 4, lx: 98 + sin(t, 1.5) * 13, ly: 286, lr: 30, rx: 142 + sin(t, 1.5, 0.3) * 13, ry: 286, rr: 30, lhx: 58, lhy: -34, rhx: 182, rhy: -34 };
    case "sleep": return { ...p, y: 4 + breathe * 4, squash: 1 - breathe * 0.02, lean: -7, lid: 1, lhx: 70, lhy: 204, rhx: 172, rhy: 204 };
    case "shrug": return { ...p, y: -4 + breathe, lhx: -8, lhy: 116, rhx: 248, rhy: 116, lean: 4 };
    case "point": return { ...p, rhx: 262, rhy: 112 + breathe * 3, lean: 5 };
    default: return p;
  }
}

/** A limb with a bend in it: the shorter the way, the more it bends. */
function limb(x1: number, y1: number, x2: number, y2: number, long: number, side: number): string {
  const dx = x2 - x1, dy = y2 - y1, far = Math.hypot(dx, dy) || 1, out = Math.sqrt(Math.max(0, long * long - far * far)) * 0.62 * side;
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M${r(x1)} ${r(y1)}Q${r((x1 + x2) / 2 - (dy / far) * out)} ${r((y1 + y2) / 2 + (dx / far) * out)} ${r(x2)} ${r(y2)}`;
}
export function partsOf(p: Pose) {
  const r = (n: number) => Math.round(n * 100) / 100, a = (p.lean * Math.PI) / 180, w = 1 / p.squash;
  // where the hips and shoulders are once the body has leaned
  const on = (x: number, y: number) => { const dx = (x - 120) * w, dy = (y - 204) * p.squash; return [120 + dx * Math.cos(a) - dy * Math.sin(a), 204 + p.y + dx * Math.sin(a) + dy * Math.cos(a)] as const; };
  const [hlx, hly] = on(96, 192), [hrx, hry] = on(144, 192), [slx, sly] = on(42, 138), [srx, sry] = on(198, 138);
  return {
    body: `translate(0 ${r(p.y)}) rotate(${r(p.lean)} 120 204) translate(120 204) scale(${r(w)} ${r(p.squash)}) translate(-120 -204)`,
    legL: limb(hlx, hly, p.lx, p.ly - 18, 90, -1), legR: limb(hrx, hry, p.rx, p.ry - 18, 90, -1),
    footL: `translate(${r(p.lx)} ${r(p.ly)}) rotate(${r(p.lr)} 0 -16)`, footR: `translate(${r(p.rx)} ${r(p.ry)}) rotate(${r(p.rr)} 0 -16)`,
    armL: limb(slx, sly, p.lhx, p.lhy + p.y * 0.5, 74, 1), armR: limb(srx, sry, p.rhx, p.rhy + p.y * 0.5, 74, -1),
    handL: `translate(${r(p.lhx)} ${r(p.lhy + p.y * 0.5)})`, handR: `translate(${r(p.rhx)} ${r(p.rhy + p.y * 0.5)})`,
  };
}
export const toward = (a: Pose, b: Pose, k: number): Pose => {
  const out = {} as Pose;
  for (const n in a) out[n as keyof Pose] = a[n as keyof Pose] + (b[n as keyof Pose] - a[n as keyof Pose]) * k;
  return out;
};
export { MOUTHS, type Mouth };
