/* Everybody is a coin, and coins are not all round. The shape goes with the colour:
   scalloped, seven-sided, square and three-sided coins are all out there in somebody's pocket. */

import type { Look } from "@/lib/looks";

export type Metal = Look["metal"];
type Tone = { base: string; deep: string; light: string };
export const TONES: Record<Metal, Tone> = {
  copper: { base: "#FF7B3E", deep: "#D44A12", light: "#FFC09C" },
  gold: { base: "#FFC42E", deep: "#DE8F00", light: "#FFE79A" },
  rose: { base: "#FF8DB8", deep: "#D94A82", light: "#FFCFE1" },
  violet: { base: "#A98BFF", deep: "#6C46DB", light: "#DACDFF" },
  blue: { base: "#4C86FF", deep: "#1746C4", light: "#B4CDFF" },
  jade: { base: "#23C48A", deep: "#0A7F52", light: "#9CECCB" },
  silver: { base: "#DCE2EC", deep: "#98A3B5", light: "#FFFFFF" },
  night: { base: "#454C68", deep: "#1C2034", light: "#8C95B8" },
};
export const INK = "#141210";
export const MID = 120;

const n1 = (n: number) => Math.round(n * 10) / 10;
/** A closed, smooth line through what `r` says for every angle. */
function around(r: (a: number) => number, steps = 48): string {
  const p = Array.from({ length: steps }, (_, i) => { const a = (i / steps) * Math.PI * 2 - Math.PI / 2; return [MID + Math.cos(a) * r(a), MID + Math.sin(a) * r(a)]; });
  const at = (i: number) => p[(i + steps) % steps];
  return p.reduce((d, q, i) => {
    const a = at(i - 1), c = at(i + 1), e = at(i + 2);
    return `${d}C${n1(q[0] + (c[0] - a[0]) / 6)} ${n1(q[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - q[0]) / 6)} ${n1(c[1] - (e[1] - q[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`;
  }, `M${n1(p[0][0])} ${n1(p[0][1])}`) + "Z";
}
/** `n` sides, and how much of the corners is left. */
const sides = (n: number, big: number, sharp: number, turn = 0) => (a: number) => {
  const w = (Math.PI * 2) / n, k = ((((a + Math.PI / 2 + turn) % w) + w) % w) - w / 2;
  return big * (1 - sharp + (sharp * Math.cos(Math.PI / n)) / Math.cos(k)) * (1 + sharp * 0.04);
};
const lobes = (n: number, big: number, deep: number) => (a: number) => big * (1 + deep * Math.cos(n * (a + Math.PI / 2)));

export const SHAPES: Record<Metal, string> = {
  // Pocketpenny: a round coin that is also something you say
  copper: "M43.9 155.5A84 84 0 1 1 91.3 198.9C78 211 58 217 41 215C32 214 31 207 36 201C45 190 48 174 43.9 155.5Z",
  gold: around(lobes(12, 83, 0.035), 96),
  rose: around(lobes(5, 82, 0.1), 60),
  violet: around(sides(7, 88, 0.72), 84),
  blue: around((a) => 80 / (Math.abs(Math.cos(a)) ** 3.6 + Math.abs(Math.sin(a)) ** 3.6) ** (1 / 3.6)),
  jade: around(sides(8, 89, 0.7, Math.PI / 8), 80),
  silver: around((a) => (78 * 92) / Math.hypot(92 * Math.cos(a), 78 * Math.sin(a))),
  night: around((a) => 86 * (1 + 0.1 * Math.cos(3 * (a - Math.PI / 2)))),
};
