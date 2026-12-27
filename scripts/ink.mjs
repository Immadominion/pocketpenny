/* Every scene in the app, drawn with one pen: a line that swells and thins, hatching for shade,
   and flat colour that sits a little off the line, like a print. Each picture has a few things in it and no more.
   Run it after a change: node scripts/ink.mjs            It writes public/ink/*.svg,
   and where the eyes and the string are for the page that moves them. */

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { SHAPES, TONES } from "../components/cast/shapes.ts";

const HOME = fileURLToPath(new URL("..", import.meta.url)), OUT = process.argv[2] ?? join(HOME, "public/ink"), CREAM = "#FFF6E0";
/** What is in the pen. */
let INK = "#17140f";
const n1 = (n) => Math.round(n * 10) / 10;

// ---------- lines ----------

/** Through all the points, smoothly. */
function curve(p, closed = false, per = 14) {
  const out = [], n = p.length, at = (i) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(at(closed ? 0 : n - 1));
  return out;
}
const round = (x, y, rx, ry = rx, from = -100, to = 260) => Array.from({ length: 49 }, (_, i) => { const a = ((from + ((to - from) * i) / 48) * Math.PI) / 180; return [x + Math.cos(a) * rx, y + Math.sin(a) * ry]; });
/** The same line, with a point every `step`. */
function even(p, step) {
  const out = [p[0]];
  let left = step;
  for (let i = 1; i < p.length; i++) {
    let [ax, ay] = p[i - 1];
    const [bx, by] = p[i];
    for (let d = Math.hypot(bx - ax, by - ay); d >= left; d = Math.hypot(bx - ax, by - ay)) { ax += ((bx - ax) * left) / d; ay += ((by - ay) * left) / d; out.push([ax, ay]); left = step; }
    left -= Math.hypot(bx - ax, by - ay);
  }
  const z = p[p.length - 1], y = out[out.length - 1];
  if (Math.hypot(z[0] - y[0], z[1] - y[1]) > step * 0.3) out.push(z);
  return out;
}
/** Reads the outlines the cast is made of. */
function read(d) {
  const t = d.match(/[MACZ]|-?[\d.]+/g), out = [];
  let i = 0, how = "", x = 0, y = 0;
  const num = () => Number(t[i++]);
  while (i < t.length) {
    if (/[MACZ]/.test(t[i])) how = t[i++];
    if (how === "Z") break;
    if (how === "M") { x = num(); y = num(); out.push([x, y]); }
    if (how === "C") {
      const [a, b, c, e, f, g] = [num(), num(), num(), num(), num(), num()];
      for (let k = 1; k <= 10; k++) { const s = k / 10, r = 1 - s; out.push([r ** 3 * x + 3 * r * r * s * a + 3 * r * s * s * c + s ** 3 * f, r ** 3 * y + 3 * r * r * s * b + 3 * r * s * s * e + s ** 3 * g]); }
      x = f; y = g;
    }
    // only Penny has one of these: the long way round a circle
    if (how === "A") {
      const r = num(); i += 4; const f = num(), g = num();
      const mx = (x + f) / 2, my = (y + g) / 2, half = Math.hypot(f - x, g - y) / 2, up = Math.sqrt(r * r - half * half), cx = mx + ((g - y) / (2 * half)) * up, cy = my - ((f - x) / (2 * half)) * up;
      const from = Math.atan2(y - cy, x - cx); let to = Math.atan2(g - cy, f - cx); while (to < from + Math.PI) to += Math.PI * 2;
      for (let k = 1; k <= 60; k++) { const a = from + ((to - from) * k) / 60; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      x = f; y = g;
    }
  }
  return [...out, out[0]];
}
/** Everything within `r` of a line. */
function tube(p, r) {
  const s = even(curve(p), 9), L = [], R = [], cap = ([x, y], a) => Array.from({ length: 7 }, (_, i) => { const q = a - Math.PI / 2 + ((i + 1) / 8) * Math.PI; return [x + Math.cos(q) * r, y + Math.sin(q) * r]; });
  const way = (i) => { const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
  s.forEach(([x, y], i) => { const a = way(i); L.push([x + Math.sin(a) * r, y - Math.cos(a) * r]); R.push([x - Math.sin(a) * r, y + Math.cos(a) * r]); });
  const all = [...L, ...cap(s[s.length - 1], way(s.length - 1)), ...R.reverse(), ...cap(s[0], way(0) + Math.PI)];
  return [...all, all[0]];
}
const move = (p, dx, dy, k = 1) => p.map(([x, y]) => [x * k + dx, y * k + dy]);

// ---------- the pen ----------

class Page {
  constructor(w, h, seed) { this.w = w; this.h = h; this.seed = seed; this.out = []; this.grain = Array.from({ length: 512 }, () => this.rnd() * 2 - 1); }
  rnd() { return (this.seed = (this.seed * 48_271) % 2_147_483_647) / 2_147_483_647; }
  /** Slow, smooth chance, from -1 to 1. */
  drift(x) { const i = Math.floor(x), t = x - i, s = t * t * (3 - 2 * t), g = (k) => this.grain[((k % 512) + 512) % 512]; return g(i) + (g(i + 1) - g(i)) * s; }

  /** One stroke. `lift` is how long it takes to come down on the paper and to leave it. */
  line(p, w = 7, { color = INK, lift = [26, 40], shake = 1.5, sway = 1, step = Math.max(5, w * 1.4) } = {}) {
    const s = even(p, step), long = (s.length - 1) * step, o = this.rnd() * 400, L = [], R = [];
    if (s.length < 2) return this;
    s.forEach(([x, y], i) => {
      const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, at = i * step;
      const ends = Math.min(1, 0.22 + (at / lift[0]) ** 0.7, 0.08 + ((long - at) / lift[1]) ** 0.7);
      const half = (w / 2) * ends * (1 + sway * (0.34 * this.drift(o + at / 88) + 0.1 * this.drift(o + 90 + at / 19))), off = shake * (this.drift(o + 200 + at / 64) + 0.3 * this.drift(o + 300 + at / 17));
      L.push([x + nx * (off + half), y + ny * (off + half)]); R.push([x + nx * (off - half), y + ny * (off - half)]);
    });
    const all = [...L, ...R.reverse()];
    let path = `M${n1(all[0][0])} ${n1(all[0][1])}`;
    for (let i = 1; i < all.length; i++) { const q = all[i], z = all[i + 1] ?? all[0]; path += `Q${n1(q[0])} ${n1(q[1])} ${n1((q[0] + z[0]) / 2)} ${n1((q[1] + z[1]) / 2)}`; }
    this.out.push(`<path d="${path}Z" fill="${color}"/>`);
    return this;
  }
  /** All the way round, and a little past where it began. */
  ring(p, w = 7, more = {}) {
    const s = even(p, 5), past = Math.min(7, Math.floor(s.length / 6));
    return this.line([...s, ...s.slice(1, past).map(([x, y], i) => [x + i * 0.35, y - i * 0.35])], w, { lift: [18, 24], ...more });
  }
  /** Flat colour, a little off. */
  flat(p, color, dx = 5, dy = 4) { this.out.push(`<path d="${even(p, 11).map(([x, y], i) => `${i ? "L" : "M"}${n1(x + dx)} ${n1(y + dy)}`).join("")}Z" fill="${color}"/>`); return this; }
  both(p, color, w = 7, more = {}) { return this.flat(p, color, more.dx, more.dy).ring(p, w, more); }
  /** Straight sides, each drawn on its own, and corners where the lines cross. */
  box(p, color, w = 6) {
    if (color) this.flat([...p, p[0]], color);
    p.forEach(([x, y], i) => { const [a, b] = p[(i + 1) % p.length], d = Math.hypot(a - x, b - y), o = 3 + this.rnd() * 5, ux = (a - x) / d, uy = (b - y) / d; this.line([[x - ux * o, y - uy * o], [a + ux * o, b + uy * o]], w, { lift: [12, 16], shake: 1.1, step: w < 5 ? 12 : 15 }); });
    return this;
  }
  /** Shade: short strokes next to each other, inside of `p`. */
  hatch(p, { angle = 58, gap = 13, w = 3.4, color = INK, miss = 0.08 } = {}) {
    const a = (angle * Math.PI) / 180, [ux, uy] = [Math.cos(a), Math.sin(a)], across = p.map(([x, y]) => -x * uy + y * ux), to = Math.max(...across);
    for (let c = Math.min(...across) + gap * 0.6; c < to; c += gap * (0.8 + this.rnd() * 0.4)) {
      const hits = [];
      p.forEach(([x, y], i) => { const [q, r] = p[(i + 1) % p.length], s = -x * uy + y * ux - c, t = -q * uy + r * ux - c; if (s * t < 0) { const k = s / (s - t), hx = x + (q - x) * k, hy = y + (r - y) * k; hits.push(hx * ux + hy * uy); } });
      hits.sort((m, n) => m - n);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        if (this.rnd() < miss) continue;
        const [s, t] = [hits[i] + this.rnd() * 7, hits[i + 1] - this.rnd() * 9];
        if (t - s > 7) this.line([[s * ux - c * uy, s * uy + c * ux], [t * ux - c * uy, t * uy + c * ux]], w, { color, lift: [8, 22], shake: 0.8 });
      }
    }
    return this;
  }
  /** A few short strokes lying on the ground, or on water. */
  marks(list, w = 5, color = INK) { for (const [x, y, long] of list) this.line(curve([[x, y], [x + long * 0.5, y - 2 - this.rnd() * 3], [x + long, y + this.rnd() * 2]]), w, { color, lift: [10, 26], shake: 0.8 }); return this; }
  sky(color) { this.out.unshift(`<path d="M0 0H${this.w}V${this.h}H0Z" fill="${color}"/>`); return this; }
  land(top, color, w = 8) { const p = curve(top); this.flat([...p, [this.w + 60, this.h + 60], [-60, this.h + 60]], color, 0, 5); return w ? this.line(p, w, { lift: [1, 1], shake: 2.2 }) : this; }
  /** Colour that changes on the way down, or on the way out from a place. */
  fade(name, stops, spot) { const all = stops.map((c, i) => `<stop offset="${n1(i / (stops.length - 1))}" stop-color="${c.slice(0, 7)}"${c.length > 7 ? ` stop-opacity="${parseInt(c.slice(7), 16) / 255}"` : ""}/>`).join(""); this.out.unshift(spot ? `<radialGradient id="${name}" gradientUnits="userSpaceOnUse" cx="${spot[0]}" cy="${spot[1]}" r="${spot[2]}">${all}</radialGradient>` : `<linearGradient id="${name}" x1="0" y1="0" x2="0" y2="1">${all}</linearGradient>`); return `url(#${name})`; }
  toString() { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h}">${this.out.join("")}</svg>\n`; }
}

// ---------- things that come up more than once ----------

const CLOUD = [[-118, 22], [-132, -6], [-104, -28], [-78, -26], [-62, -62], [-14, -72], [22, -46], [58, -58], [92, -34], [92, -14], [124, -8], [128, 18], [104, 28]];
function cloud(g, x, y, k, color = CREAM, w = 7) {
  const p = curve(move(CLOUD, x, y, k));
  g.flat([...p, p[0]], color).line(p, w).line([[x - 96 * k, y + 31 * k], [x - 10 * k, y + 29 * k]], w * 0.7).line([[x + 24 * k, y + 32 * k], [x + 70 * k, y + 31 * k]], w * 0.6);
  g.line(curve(move([[-30, -34], [-10, -46], [10, -38]], x, y, k)), w * 0.6);
}
function sun(g, x, y, r, color, rays = 0) {
  g.both(round(x, y, r), color, 7);
  for (let i = 0; i < rays; i++) { const a = (i / rays) * Math.PI * 2 + 0.1, [c, s] = [Math.cos(a), Math.sin(a)], far = r + 46 + (i % 2) * 16; g.line([[x + c * (r + 20), y + s * (r + 20)], [x + c * far, y + s * far]], 6, { lift: [8, 14] }); }
}
const grass = (g, list, color = INK) => list.forEach(([x, y, h = 22]) => { for (const [dx, k] of [[-8, 0.7], [0, 1], [9, 0.8]]) g.line(curve([[x + dx * 0.4, y], [x + dx * 0.7, y - h * k * 0.6], [x + dx * 1.5, y - h * k]]), 4.5, { color, lift: [4, 14], shake: 0.6 }); });
function pine(g, x, y, h, color, snow) {
  g.box([[x - h * 0.05, y - h * 0.16], [x + h * 0.05, y - h * 0.16], [x + h * 0.05, y], [x - h * 0.05, y]], "#8A5A3C", 5);
  for (const [top, low, wide] of [[0.5, 0.13, 0.31], [0.76, 0.4, 0.24], [1, 0.64, 0.17]]) {
    const p = [...curve([[x, y - h * top], [x - wide * h * 0.45, y - h * (top + low) * 0.5], [x - wide * h, y - h * low]]), ...curve([[x - wide * h, y - h * low], [x - wide * h * 0.3, y - h * low + 7], [x + wide * h * 0.4, y - h * low + 5], [x + wide * h, y - h * low]]), ...curve([[x + wide * h, y - h * low], [x + wide * h * 0.45, y - h * (top + low) * 0.5], [x, y - h * top]])];
    g.both(p, color, 6);
    g.hatch([[x + wide * h * 0.12, y - h * (top * 0.45 + low * 0.55)], [x + wide * h * 0.86, y - h * low - 4], [x + wide * h * 0.1, y - h * low]], { angle: 64, gap: 10, w: 3 });
    if (snow) g.flat(curve([[x, y - h * top + 6], [x - wide * h * 0.24, y - h * (top * 0.72 + low * 0.28)], [x - wide * h * 0.02, y - h * (top * 0.78 + low * 0.22)], [x + wide * h * 0.2, y - h * (top * 0.72 + low * 0.28)]], true), "#fff", 0, 2);
  }
}
function umbrella(g, x, y, r, colors, tilt = 0) {
  const a = (tilt * Math.PI) / 180, at = (u, v) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)], n = 5;
  g.line([at(0, -r * 0.2), at(0, r * 1.45)], 9, { lift: [4, 8] });
  const rib = (i) => Array.from({ length: 11 }, (_, j) => { const t = (j / 10) * (Math.PI / 2); return at(-Math.cos((i / n) * Math.PI) * r * Math.sin(t), -r * 0.78 * Math.cos(t)); });
  const hem = (i) => { const [m, q] = [i, i + 1].map((k) => -Math.cos((k / n) * Math.PI) * r); return curve([at(m, 0), at((m + q) / 2, -r * 0.1), at(q, 0)]); };
  for (let i = 0; i < n; i++) g.flat([...rib(i), ...hem(i), ...rib(i + 1).reverse()], colors[i % colors.length], 4, 3);
  g.line([...rib(0).reverse(), ...rib(n).slice(1)], 8);
  for (let i = 0; i < n; i++) g.line(hem(i), 6, { lift: [6, 8] });
  for (let i = 1; i < n; i++) g.line(rib(i), 5, { lift: [6, 10] });
  g.line([at(0, -r * 0.76), at(0, -r * 0.95)], 8, { lift: [4, 4] });
}

// ---------- the places ----------

/* 1600 by 900, cut from the top and the sides. Up on the left there is always something to read,
   and at the right on the ground somebody stands. What there is to see is near the middle, and low.
   On a page of its own the words are in the middle. There everything to see goes `aside`, by this much to the right. */
const ASIDE = 400;
const PLACES = {
  sea(g, aside = 0) {
    g.sky("#FFD3AE");
    const r = round(790 + aside, 650, 150, 150, 180, 360);
    g.flat([...r, r[0]], "#FF7F52").line(r, 8);
    g.land([[-40, 652], [400, 650], [900, 654], [1640, 650]], "#58AFC4");
    // the sun lies on the water
    g.marks([[680, 684, 210], [730, 712, 130], [700, 742, 180], [760, 772, 90]].map(([x, y, w]) => [x + aside, y, w]), 8, "#FFD3AE");
    g.marks([[180, 712, 130], [420, 770, 170], [90, 820, 190], [560, 838, 160], ...(aside ? [[760, 716, 120], [880, 800, 190]] : [[1010, 706, 120], [1160, 790, 190]]), [870, 846, 150], [1430, 726, 130], [1420, 846, 170]], 5);
    const [x, y] = [890 + aside, 656];
    g.both(curve([[x + 6, y - 178], [x - 46, y - 100], [x - 74, y - 34], [x - 34, y - 28], [x + 6, y - 30]]).concat([[x + 6, y - 178]]), CREAM, 6);
    g.both(curve([[x + 16, y - 158], [x + 54, y - 92], [x + 66, y - 36], [x + 40, y - 30], [x + 16, y - 32]]).concat([[x + 16, y - 158]]), "#F04E37", 6);
    g.line([[x + 11, y - 190], [x + 11, y - 12]], 7);
    g.both([...curve([[x - 86, y - 16], [x, y - 10], [x + 92, y - 18]]), ...curve([[x + 92, y - 18], [x + 60, y + 18], [x, y + 24], [x - 58, y + 16], [x - 86, y - 16]])], "#2E5E86", 7);
    g.hatch([[x - 20, y - 6], [x + 78, y - 8], [x + 54, y + 16], [x - 10, y + 20]], { gap: 11, w: 3 });
    for (const [bx, by, k] of [[1180 + aside * 0.5, 300, 1], [1262 + aside * 0.5, 348, 0.7]]) g.line(curve(move([[-34, 6], [-20, -10], [0, 4], [20, -12], [36, 2]], bx, by, k)), 6);
  },
  hills(g, aside = 0) {
    g.sky("#8FD0E8");
    sun(g, 1080 + aside * 0.8, 210, 62, "#FFD04A", 12);
    cloud(g, 700 - aside, 250, aside ? 1 : 0.7);
    g.land([[-40, 700], [240, 610], [560, 640], [820, 700], [1120, 610], [1400, 560], [1640, 620]], "#BFE08A");
    g.hatch([[1180, 612], [1400, 574], [1560, 606], [1500, 640], [1300, 640]], { gap: 20, w: 3.6, angle: 70, color: "#6FA64A" });
    g.land([[-40, 800], [260, 770], [640, 728], [1000, 752], [1320, 792], [1640, 760]], "#74BF5C");
    const [x, y] = aside ? [1260, 790] : [880, 744];
    g.both([[x - 15, y], [x - 9, y - 70], [x - 12, y - 130], [x + 14, y - 130], [x + 12, y - 70], [x + 20, y], [x - 15, y]], "#9A6240", 7);
    g.both(curve([[x - 88, y - 150], [x - 98, y - 200], [x - 66, y - 236], [x - 34, y - 282], [x + 24, y - 286], [x + 58, y - 246], [x + 96, y - 214], [x + 92, y - 158], [x + 44, y - 128], [x - 36, y - 124]], true), "#2F9560", 8);
    g.hatch(curve([[x + 24, y - 142], [x + 80, y - 168], [x + 84, y - 208], [x + 52, y - 228], [x + 50, y - 176]], true), { gap: 12, angle: 60 });
    for (const [ax, ay] of [[-46, -186], [-10, -240], [14, -196]]) g.both(round(x + ax, y + ay, 10), "#F04E37", 4.5, { dx: 2, dy: 2 });
    grass(g, [[380, 780], [470, 764], ...(aside ? [[1230, 798], [1330, 806], [900, 762]] : [[860, 754], [950, 764], [1180, 800]]), [240, 830], [1420, 830]]);
  },
  city(g, aside = 0) {
    g.sky("#5A4391");
    sun(g, 830 + aside * 0.95, 560, 170, "#FF8A5B");
    const house = (x, wide, top, color, rows, roof) => {
      g.box([[x, top], [x + wide, top], [x + wide, 960], [x, 960]], color, 7);
      if (roof === "tank") { g.line([[x + wide * 0.3, top], [x + wide * 0.34, top - 26]], 5); g.line([[x + wide * 0.62, top], [x + wide * 0.58, top - 26]], 5); g.box([[x + wide * 0.27, top - 74], [x + wide * 0.65, top - 74], [x + wide * 0.62, top - 24], [x + wide * 0.3, top - 24]], "#C46A4A", 6).box([[x + wide * 0.22, top - 74], [x + wide * 0.46, top - 104], [x + wide * 0.7, top - 74]], "#2C2456", 6); }
      if (roof === "mast") g.line([[x + wide * 0.5, top], [x + wide * 0.5, top - 90]], 6).line([[x + wide * 0.32, top - 62], [x + wide * 0.68, top - 66]], 5);
      if (roof === "step") g.box([[x + wide * 0.2, top - 38], [x + wide * 0.8, top - 38], [x + wide * 0.8, top], [x + wide * 0.2, top]], color, 6);
      const cols = Math.max(2, Math.round(wide / 62)), gap = wide / cols;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const wx = x + gap * (c + 0.5) - 13, wy = top + 40 + r * 74, lit = g.rnd() < 0.42; g.box([[wx, wy], [wx + 26, wy], [wx + 26, wy + 36], [wx, wy + 36]], lit ? "#FFD766" : "#2C2456", 4); }
      g.hatch([[x + wide * 0.84, top + 8], [x + wide - 4, top + 8], [x + wide - 4, 900], [x + wide * 0.88, 900]], { gap: 22, w: 3.4, angle: 74 });
    };
    house(-30, 230, 700, "#8A5AA8", 3);
    house(1230, 200, 640, "#8A5AA8", 4, "step");
    house(430, 180, 640, "#B95F90", 4, "mast");
    house(960, 210, 600, "#D9667F", 5, "tank");
    house(190, 260, 740, "#D9667F", 3, "tank");
    house(600, 240, 730, "#7C55A6", 3, "step");
    house(1400, 260, 720, "#B95F90", 3);
    house(820, 170, 790, "#B95F90", 2);
    house(1150, 130, 800, "#7C55A6", 2);
  },
  lake(g, aside = 0) {
    g.sky("#2F4C8C");
    const [mx, my] = aside ? [890 + aside, 262] : [1150, 280], from = [mx - 46, my - 22], far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const lit = round(mx, my, 104, 104, 200, 560).filter((p) => far(p, from) > 92), dark = round(...from, 92, 92, 180, 540).filter((p) => far(p, [mx, my]) < 104);
    const m = [...lit, ...dark.reverse(), lit[0]];
    g.both(m, "#FFE7A3", 7);
    for (const [x, y, k] of aside ? [[330, 210, 1], [160, 340, 0.7], [250, 90, 0.6], [1180, 110, 0.7], [1500, 170, 1], [1470, 400, 0.6]] : [[760, 110, 0.8], [930, 180, 1], [1390, 430, 0.9], [1360, 190, 0.6], [640, 60, 0.6], [330, 215, 0.7]]) { const a = 17 * k; g.line([[x - a, y], [x + a, y + 1]], 5, { color: CREAM, lift: [9, 9] }).line([[x, y - a], [x + 1, y + a]], 5, { color: CREAM, lift: [9, 9] }); }
    // on a page there is a box in the middle, so the high one stands left of it
    const hills = aside ? [[-40, 610], [70, 600], [240, 560], [420, 450], [550, 560], [660, 520], [840, 620], [1050, 570], [1240, 630], [1430, 540], [1640, 610]] : [[-40, 610], [180, 590], [420, 640], [620, 560], [800, 450], [930, 560], [1040, 520], [1220, 620], [1430, 540], [1640, 610]], to = aside ? -380 : 0;
    g.flat([[-40, 700], ...curve(hills), [1640, 700]], "#4B6FB5", 0, 0);
    g.line(curve(hills), 8, { lift: [1, 1] });
    g.flat(curve([[800, 454], [756, 494], [782, 490], [802, 510], [824, 486], [850, 500]].map(([x, y]) => [x + to, y]), true), CREAM, 0, 3);
    g.hatch([[820, 474], [916, 566], [950, 650], [850, 660], [830, 560]].map(([x, y]) => [x + to, y]), { gap: 16, angle: 62 });
    g.hatch([[1440, 552], [1590, 606], [1560, 660], [1450, 650]], { gap: 18, angle: 62 });
    g.land([[-40, 694], [500, 690], [1100, 696], [1640, 690]], "#3B62A6");
    g.marks([[830, 728, 140], [860, 756, 90], [820, 786, 160], [870, 816, 70]].map(([x, y, w]) => [x + (aside || 260), y, w]), 7, "#FFE7A3");
    g.marks([[240, 760, 150], [520, 810, 190], [120, 850, 170], ...(aside ? [[820, 750, 130], [930, 830, 180]] : [[820, 750, 130], [1370, 770, 150]]), [1010, 868, 150]], 5);
  },
  dunes(g, aside = 0) {
    g.sky("#F6BFC4");
    sun(g, 850 + aside * 0.9, 330, 92, "#FFF0CF");
    g.land([[-40, 640], [260, 590], [560, 650], [820, 700], [1160, 600], [1420, 560], [1640, 610]], "#F8C884");
    g.hatch(curve([[1180, 606], [1420, 574], [1600, 612], [1520, 668], [1330, 660]], true), { gap: 19, angle: 24, w: 3.6, color: "#C9743C" });
    g.land([[-40, 730], [200, 700], [520, 640], [700, 690], [960, 780], [1300, 760], [1640, 800]], "#F2A158");
    const ridge = curve([[520, 644], [580, 716], [560, 790], [620, 860], [600, 930]]);
    g.line(ridge, 7);
    if (!aside) g.hatch([[530, 662], [700, 706], [880, 772], [900, 900], [620, 900], [630, 850], [574, 790], [592, 716]], { gap: 20, angle: 32, w: 4 });
    const [x, y] = [940 + aside * 1.1, 790], limb = (p, w) => g.both(tube(p, w / 2 + 3), "#3F9C6B", 6, { dx: 3, dy: 2 });
    limb([[x + 6, y - 78], [x + 46, y - 84], [x + 54, y - 134]], 20);
    limb([[x - 4, y - 54], [x - 42, y - 62], [x - 48, y - 104]], 20);
    limb([[x, y + 8], [x + 3, y - 80], [x, y - 176]], 30);
    for (const [a, b] of [[-3, -140], [6, -110], [-2, -80], [5, -48], [-3, -20]]) g.line([[x + a, y + b], [x + a, y + b + 14]], 3.4, { lift: [4, 6] });
    g.marks([[x - 60, y + 14, 150]], 6);
  },
  beach(g, aside = 0) {
    g.sky("#8EDAD6");
    cloud(g, aside ? 300 : 1010, 260, aside ? 1 : 0.75);
    g.land([[-40, 610], [600, 606], [1100, 612], [1640, 606]], "#2F9DB3");
    g.marks([[180, 648, 150], [560, 640, 120], [960, 654, 170], [1320, 640, 140]], 5);
    g.flat([[-40, 900], ...curve([[-40, 716], [260, 686], [560, 712], [900, 680], [1240, 706], [1640, 676]]), [1640, 900]], CREAM, 0, -14);
    g.land([[-40, 716], [260, 686], [560, 712], [900, 680], [1240, 706], [1640, 676]], "#FFDD94", 7);
    umbrella(g, 850 + aside, 600, 156, ["#F04E37", CREAM], -12);
    const to = (list) => list.map(([x, y]) => [x + aside, y]);
    g.both(to([[920, 836], [1090, 806], [1150, 846], [972, 880], [920, 836]]), "#F7A8C0", 6);
    g.line(to([[946, 846], [1002, 872]]), 5).line(to([[1090, 812], [1140, 840]]), 5);
    const b = round(712 + aside, 810, 34);
    g.both(b, "#FFC42E", 6).line(curve(to([[684, 790], [712, 806], [744, 798]])), 5).line(curve(to([[702, 778], [700, 814], [716, 842]])), 5);
    g.marks([[300, 790, 60], [420, 850, 80], [180, 860, 50], ...(aside ? [[760, 770, 60], [880, 850, 80]] : [[1190, 770, 60], [1330, 850, 80]]), [1080, 868, 50]], 5);
  },
  snow(g, aside = 0) {
    g.sky("#A9CDE8");
    g.land([[-40, 640], [220, 560], [460, 620], [760, 540], [1060, 630], [1340, 540], [1640, 620]], "#DDEBF5");
    g.hatch(curve([[780, 552], [940, 600], [1040, 640], [930, 690], [800, 640]], true), { gap: 20, angle: 60, w: 3.6, color: "#7FA3C4" });
    g.hatch(curve([[1360, 552], [1530, 600], [1600, 640], [1480, 680], [1380, 630]], true), { gap: 20, angle: 60, w: 3.6, color: "#7FA3C4" });
    const [x, y] = aside ? [1230, 786] : [775, 742];
    g.box([[x, y - 84], [x + 170, y - 84], [x + 170, y + 20], [x, y + 20]], "#C4553D", 7);
    for (const k of [24, 50, 76]) g.line([[x + 6, y - 84 + k], [x + 62, y - 84 + k]], 3.6);
    g.box([[x + 104, y - 62], [x + 146, y - 62], [x + 146, y - 24], [x + 104, y - 24]], "#FFD766", 5).line([[x + 125, y - 60], [x + 125, y - 26]], 4);
    g.box([[x + 118, y - 196], [x + 146, y - 196], [x + 146, y - 130], [x + 118, y - 130]], "#8A5A3C", 6);
    g.both([[x - 28, y - 76], [x + 84, y - 172], [x + 200, y - 76], [x - 28, y - 76]], "#fff", 8);
    g.line(curve([[x + 132, y - 214], [x + 116, y - 246], [x + 146, y - 270], [x + 128, y - 306]]), 6);
    pine(g, ...(aside ? [1120, 806] : [672, 774]), 240, "#3A8469", true);
    g.land([[-40, 800], [300, 780], [640, 762], [900, 752], [1240, 800], [1640, 770]], "#fff");
    g.marks([[720, 806, 70], [980, 822 + aside * 0.05, 90], [420, 846, 80], [1240, 846, 100], [240, 830, 50]], 5, "#7FA3C4");
  },
  rain(g, aside = 0) {
    g.sky("#A5CCC6");
    const at = 1060 + aside * 0.65, bow = (r, c) => { const p = round(at, 800, r, r, 180, 360), q = round(at, 800, r - 42, r - 42, 180, 360).reverse(); g.flat([...p, ...q], c, 0, 0); };
    bow(370, "#F0604A"); bow(328, "#FFCB45"); bow(286, "#4E8FD9");
    for (const r of [370, 328, 286, 244]) g.line(round(at, 800, r, r, 178, 362), 6.5, { lift: [1, 1] });
    const over = aside ? -1050 : 0;
    cloud(g, 1330 + over, 250, 1, "#EAF3EF", 8);
    g.hatch(curve([[1280, 250], [1380, 238], [1430, 254], [1400, 270], [1300, 272]].map(([x, y]) => [x + over, y]), true), { gap: 14, w: 3.4 });
    for (const [x, y] of [[1270, 320], [1330, 340], [1390, 316], [1300, 386], [1370, 396]].map(([x, y]) => [x + over, y])) g.line([[x, y], [x - 12, y + 34]], 5, { lift: [8, 10] });
    g.land([[-40, 770], [360, 730], [760, 752], [1160, 730], [1640, 762]], "#8CC07E");
    for (const [x, y, a, b] of [[800, 834, 150, 24], [400, 812, 90, 15], [1240, 850, 110, 18]]) { g.both(round(x, y, a, b), "#D6EEF2", 6); g.marks([[x - a * 0.4, y - 2, a * 0.6]], 4); }
    grass(g, [[240, 790], [1100, 770], [560, 850], [1420, 800], [650, 776]]);
  },
};

// ---------- the way in ----------

/** A round tree. */
function tree(g, x, y, h, color, shade) {
  const r = h * 0.33, cy = y - h * 0.66, top = curve(Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * Math.PI * 2 - 1.2, k = r * (i % 2 ? 1.1 : 0.9) * (0.96 + g.rnd() * 0.1); return [x + Math.cos(a) * k, cy + Math.sin(a) * k * 1.14]; }), true);
  g.both([[x - h * 0.035, y], [x - h * 0.022, cy], [x + h * 0.022, cy], [x + h * 0.045, y], [x - h * 0.035, y]], "#E9B48F", 5.5);
  g.both(top, color, 6.5, { dx: 3, dy: 3 });
  g.hatch(curve([[x + r * 0.1, cy + r * 0.92], [x + r * 0.7, cy + r * 0.56], [x + r * 0.92, cy - r * 0.2], [x + r * 0.5, cy + r * 0.16]], true), { angle: 58, gap: 13, w: 4, color: shade, miss: 0 });
  g.line(curve([[x - r * 0.5, cy - r * 0.1], [x - r * 0.32, cy - r * 0.42], [x + r * 0.02, cy - r * 0.36]]), 4.5, { shake: 0.6 });
}
/** A small house, seen from the front. */
function house(g, x, y, w, h, wall, roof) {
  g.box([[x, y - h], [x + w, y - h], [x + w, y], [x, y]], wall, 5);
  g.box([[x + w * 0.66, y - h * 1.62], [x + w * 0.82, y - h * 1.62], [x + w * 0.82, y - h * 1.2], [x + w * 0.66, y - h * 1.2]], wall, 4.5);
  g.both([[x - w * 0.12, y - h * 0.98], [x + w * 0.5, y - h * 1.62], [x + w * 1.12, y - h * 0.98], [x - w * 0.12, y - h * 0.98]], roof, 5.5, { dx: 2, dy: 2 });
  g.box([[x + w * 0.16, y - h * 0.72], [x + w * 0.42, y - h * 0.72], [x + w * 0.42, y - h * 0.4], [x + w * 0.16, y - h * 0.4]], "#FFF8EC", 4);
  g.box([[x + w * 0.58, y - h * 0.62], [x + w * 0.84, y - h * 0.62], [x + w * 0.84, y], [x + w * 0.58, y]], "#FFF8EC", 4);
}
/** A leaf, from where it grows. */
function leaf(g, x, y, long, angle, color, wide = 0.2) {
  const a = (angle * Math.PI) / 180, at = (u, v) => [x + (u * Math.cos(a) - v * Math.sin(a)) * long, y + (u * Math.sin(a) + v * Math.cos(a)) * long];
  g.both([...curve([at(0, 0), at(0.3, -wide), at(0.68, -wide * 0.72), at(1, 0)]), ...curve([at(1, 0), at(0.62, wide * 0.8), at(0.26, wide * 0.7), at(0, 0)])], color, 6, { dx: 3, dy: 2 });
  g.line(curve([at(0.02, 0), at(0.5, -0.02), at(0.88, 0)]), 4.5, { shake: 0.7 });
  for (const u of [0.3, 0.48, 0.66]) g.line([at(u, 0), at(u + 0.11, -wide * 0.5)], 3.4, { lift: [4, 12] }).line([at(u, 0), at(u + 0.11, wide * 0.44)], 3.4, { lift: [4, 12] });
}

/** An early morning, behind all of it. Pale, and drawn in brown instead of black, so that nothing in it is as strong as the box. The light is where the box stands, and what there is to see is out at the sides. */
const WAY = { w: 2400, h: 1350, ground: 1132 };
function land(g) {
  const high = curve([[-40, 800], [300, 716], [760, 800], [1200, 846], [1640, 796], [2100, 690], [2440, 770]]), mid = curve([[-40, 930], [360, 868], [900, 950], [1400, 992], [1900, 890], [2440, 940]]), low = curve([[-40, 1066], [600, 1050], [1300, 1076], [2440, 1052]]), end = [[2440, 1400], [-40, 1400]];
  const sky = g.fade("s", ["#FFD3B0", "#FFE9D0", "#FFF3E2"]), light = g.fade("l", ["#FFFDF7", "#FFFBF0", "#FFF6E600"], [1200, 640, 760]), one = g.fade("a", ["#D3E9C4", "#E9F3DA"]), two = g.fade("b", ["#B2D9B0", "#D2E9C4"]), three = g.fade("c", ["#FFE3A8", "#FFCB78"]);
  INK = "#B98672";
  cloud(g, 400, 330, 1.25, "#FFF6E8", 6); cloud(g, 2010, 250, 1.45, "#FFF6E8", 6); cloud(g, 1590, 120, 0.7, "#FFF6E8", 5);
  for (const [x, y, k] of [[870, 196, 1], [930, 166, 0.8]]) g.line(curve([[x - 22 * k, y - 8 * k], [x - 10 * k, y - 14 * k], [x, y], [x + 12 * k, y - 15 * k], [x + 24 * k, y - 10 * k]]), 5, { lift: [8, 12], shake: 0.5 });
  INK = "#A9705C";
  house(g, 1930, 742, 76, 84, "#FFE9CF", "#F4A98A"); house(g, 2034, 720, 92, 104, "#FFD9A0", "#EE8F72"); house(g, 2152, 722, 72, 78, "#F9C9C2", "#C98FB0");
  g.flat([...high, ...end], one, 0, 0).line(high, 6.5, { lift: [1, 1], shake: 2.4 });
  g.hatch(curve([[1990, 742], [2130, 716], [2330, 760], [2260, 830], [2080, 810]], true), { gap: 24, w: 4, color: "#A9CFA0" });
  tree(g, 190, 836, 250, "#9FD2BC", "#71B49A"); tree(g, 340, 852, 180, "#BFE0A6", "#90C27E"); tree(g, 2290, 846, 200, "#9FD2BC", "#71B49A");
  g.flat([...mid, ...end], two, 0, 0).line(mid, 7, { lift: [1, 1], shake: 2.2 });
  g.hatch(curve([[300, 890], [520, 902], [760, 950], [660, 1010], [420, 960]], true), { gap: 24, w: 4, color: "#8CC08E" });
  g.flat([...low, ...end], three, 0, 0).line(low, 8, { lift: [1, 1], shake: 2 });
  INK = "#A5644A";
  g.marks([[90, 1130, 80], [640, 1190, 120], [860, 1130, 70], [1260, 1240, 120], [1500, 1140, 90], [1740, 1210, 110], [2240, 1130, 80], [1060, 1290, 90]], 5.5, "#E0A050");
  grass(g, [[96, 1060, 34], [760, 1058, 30], [1630, 1070, 32], [2300, 1056, 36], [900, 1230, 28], [1560, 1262, 30]], "#C98A45");
  // what grows in the corners
  for (const [x, y, long, a, c] of [[330, 1380, 250, -52, "#F7B896"], [250, 1390, 330, -84, "#F29C7C"], [180, 1390, 280, -116, "#F7B896"], [380, 1392, 190, -24, "#F29C7C"], [2090, 1384, 230, -128, "#BFE0C6"], [2170, 1392, 300, -96, "#9FD0B0"], [2250, 1390, 260, -62, "#BFE0C6"], [2040, 1394, 170, -152, "#9FD0B0"]]) leaf(g, x, y, long, a, c);
  // the light goes over the hills, and under everything that is close
  g.out.splice(g.out.length, 0, `<path d="M0 0H2400V1350H0Z" fill="${light}"/>`);
  g.sky(sky);
}

/** Somebody, in ink. Their pupils are left out: the page draws those, and they move. */
function person(g, { tone, x, ground, k, eyes, mouth, legs, hand, far, shoes }) {
  const c = TONES[tone], top = ground - 306 * k, at = (u, v) => [x + (u - 120) * k, top + v * k], shape = read(SHAPES[tone]).map(([u, v]) => at(u, v));
  for (const [hip, foot, way] of legs) {
    g.line(curve([at(hip, 190), at((hip + foot) / 2 + way * 5, 246), at(foot, 292)]), 13 * k, { lift: [1, 1], shake: 0.6 });
    const [fx, fy] = at(foot, 306), s = (u, v) => [fx + u * way * k, fy + v * k];
    g.both(curve([s(-17, -26), s(2, -30), s(12, -22), s(34, -14), s(40, -2), s(12, 2), s(-16, 1), s(-20, -10)], true), shoes, 6.5 * k, { dx: 2, dy: 1 });
    g.line([s(-17, -7), s(38, -6)], 4.5 * k, { shake: 0.4 }).line([s(6, -24), s(1, -15)], 3.6 * k, { lift: [3, 5] }).line([s(14, -20), s(9, -12)], 3.6 * k, { lift: [3, 5] });
  }
  // the far arm goes behind
  g.line(curve(far.map(([u, v]) => at(u, v))), 12 * k, { lift: [1, 1], shake: 0.6 });
  g.both(round(...at(...far[far.length - 1]), 15 * k), c.base, 6 * k, { dx: 2, dy: 1 });
  g.flat(shape, c.deep, 13 * k, 7 * k).flat(shape, c.base, 0, 0);
  // the shade is hatching, not another colour
  const low = shape.filter(([px, py]) => (px - x) * 0.8 + (py - at(0, 120)[1]) > 52 * k), inner = low.map(([px, py]) => [x + (px - x) * 0.6, at(0, 120)[1] + (py - at(0, 120)[1]) * 0.6]).reverse();
  if (low.length > 4) g.hatch([...low.map(([px, py]) => [x + (px - x) * 0.93, at(0, 120)[1] + (py - at(0, 120)[1]) * 0.93]), ...inner], { angle: 52, gap: 11 * k, w: 4 * k, color: c.deep, miss: 0 });
  g.ring(shape, 9 * k, { shake: 1.2 });
  g.line(curve([at(62, 98), at(74, 70), at(100, 54)]), 9 * k, { color: c.light, shake: 0.5 });
  for (const [ex, ey, r] of eyes) g.both(round(...at(ex, ey), r * k), "#fff", 7 * k, { dx: 0, dy: 0, shake: 0.7 });
  mouth(g, at, k);
  g.line(curve(hand.map(([u, v]) => at(u, v))), 12 * k, { lift: [1, 1], shake: 0.6 });
  return at;
}
/** A tin with a string in the bottom of it. `way` is where the string goes. */
function tin(g, x, y, k, way, tilt) {
  const a = (tilt * Math.PI) / 180, at = (u, v) => [x + (u * Math.cos(a) - v * Math.sin(a)) * k * way, y + (u * Math.sin(a) + v * Math.cos(a)) * k];
  g.both([at(-24, -25), at(26, -23), at(26, 23), at(-24, 25), at(-24, -25)], "#FFF8EC", 6 * k, { dx: 2, dy: 1 });
  g.flat([at(-8, -23), at(14, -22), at(14, 22), at(-8, 23), at(-8, -23)], "#F04E37", 1, 1).line([at(-8, -24), at(-8, 24)], 4 * k, { lift: [4, 4], shake: 0.4 }).line([at(14, -23), at(14, 23)], 4 * k, { lift: [4, 4], shake: 0.4 });
  g.both(curve([at(-24, -25), at(-32, 0), at(-24, 25), at(-17, 0)], true), "#E3C9B4", 5.5 * k, { dx: 1, dy: 0 });
  return at(27, 0);
}
/** Both of them look at the string between them. The page draws that, because it knows how far apart they are. */
const FRIEND = { w: 440, h: 440, ground: 420 }, seen = (at, eyes, k) => eyes.map(([u, v, r]) => [...at(u, v).map(n1), n1(r * k)]);
function penny(g) {
  const k = 1.3, eyes = [[93, 110, 24], [148, 110, 24]], at = person(g, {
    tone: "copper", x: 196, ground: FRIEND.ground, k, shoes: "#FFF8EC", eyes,
    legs: [[98, 88, -1], [146, 158, 1]], far: [[44, 140], [14, 158], [20, 196]], hand: [[196, 156], [232, 172], [226, 140]],
    mouth: (q, at, k) => q.both(curve([at(92, 146), at(120, 153), at(149, 145), at(142, 172), at(120, 180), at(98, 172)], true), "#7A1420", 6 * k, { dx: 0, dy: 0 }).flat(curve([at(106, 172), at(120, 166), at(135, 171), at(120, 179)], true), "#FF8A70", 0, -1),
  });
  const end = tin(g, ...at(222, 118), 1.3, 1, -8);
  g.both(round(...at(226, 142), 17), TONES.copper.base, 7, { dx: 2, dy: 1 });
  return { eyes: seen(at, eyes, k), end: end.map(n1) };
}
function pal(g) {
  const k = 1.14, eyes = [[120, 102, 35]], at = person(g, {
    tone: "violet", x: 250, ground: FRIEND.ground, k, shoes: "#F04E37", eyes,
    legs: [[100, 92, -1], [142, 146, -1]], far: [[198, 132], [236, 108], [246, 66]], hand: [[44, 152], [8, 168], [16, 128]],
    mouth: (q, at, k) => q.line(curve([at(98, 158), at(120, 174), at(142, 156)]), 7 * k, { shake: 0.4 }),
  });
  const end = tin(g, ...at(20, 108), 1.16, -1, -6);
  g.both(round(...at(18, 130), 15), TONES.violet.base, 6.5, { dx: 2, dy: 1 });
  return { eyes: seen(at, eyes, k), end: end.map(n1) };
}

mkdirSync(OUT, { recursive: true });
const put = (name, g) => { const s = `${g}`; writeFileSync(join(OUT, `${name}.svg`), s); console.log(name.padEnd(8), `${(s.length / 1024).toFixed(0)} KB`); };
let seed = 11;
for (const [name, draw] of Object.entries(PLACES)) {
  seed += 1_009;
  for (const [end, aside] of [["", 0], ["-page", ASIDE]]) { const g = new Page(1600, 900, seed); draw(g, aside); put(name + end, g); }
}
const g = new Page(WAY.w, WAY.h, 77); land(g); put("land", g);
INK = "#3A1D14";
const live = Object.fromEntries([["friend", penny, 4_242], ["pal", pal, 4_343]].map(([name, draw, seed]) => { const f = new Page(FRIEND.w, FRIEND.h, seed), at = draw(f); put(name, f); return [name, at]; }));
INK = "#17140f";
// paper: a small piece of it, over and over
const PAPER = 192, dots = Buffer.alloc(PAPER * PAPER * 4), chance = new Page(1, 1, 515);
for (let i = 0; i < PAPER * PAPER; i++) { const v = chance.rnd(); dots.set(v < 0.5 ? [150, 84, 52, Math.round(chance.rnd() ** 2 * 30)] : [255, 252, 244, Math.round(chance.rnd() ** 2 * 54)], i * 4); }
await sharp(dots, { raw: { width: PAPER, height: PAPER, channels: 4 } }).webp({ quality: 40, alphaQuality: 40 }).toFile(join(OUT, "paper.webp"));
const c = new Page(100, 100, 99);
c.flat(round(50, 50, 35), TONES.copper.deep, 6, 4).both(round(50, 50, 35), TONES.copper.base, 6, { dx: 0, dy: 0 }).ring(round(50, 50, 25), 2.6, { color: TONES.copper.deep });
c.line([[40, 40], [52, 32], [52, 66]], 7, { lift: [4, 5], shake: 0.4 }).line([[41, 67], [62, 66]], 6, { lift: [4, 5], shake: 0.4 });
put("penny", c);
// the glass and the coins go behind this
const j = new Page(200, 250, 31);
j.ring(curve([[46, 56], [26, 78], [20, 110], [21, 170], [24, 220], [50, 239], [100, 241], [150, 239], [176, 220], [179, 170], [180, 110], [174, 78], [154, 56]], true), 9, { shake: 1 });
j.both(curve([[38, 24], [40, 14], [100, 11], [160, 14], [163, 26], [162, 48], [158, 56], [100, 58], [42, 56], [38, 46]], true), "#F04E37", 8, { dx: 3, dy: 2 }).line([[46, 42], [152, 43]], 4, { lift: [8, 14] });
j.line(curve([[44, 92], [40, 116], [40, 146]]), 9, { color: "#fff", shake: 0.6 }).line([[41, 164], [42, 176]], 8, { color: "#fff", lift: [4, 6] });
put("jar", j);
if (!process.argv[2]) {
  writeFileSync(join(HOME, "components/app/friends.json"), `${JSON.stringify(live)}\n`);
  // browsers keep a drawing for a week, so a changed one needs another address
  const all = createHash("sha256");
  for (const f of readdirSync(OUT).sort()) all.update(f).update(readFileSync(join(OUT, f)));
  writeFileSync(join(HOME, "components/sky/drawn.json"), `${JSON.stringify({ v: all.digest("hex").slice(0, 8) })}\n`);
}
