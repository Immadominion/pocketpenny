/* What the page does with the scroll. Everybody says which part of the page they care about, once.
   Where things are is measured when the page changes size and never while it moves, so a frame only ever writes. */

import { onFrame } from "./frame";

export type Seen = {
  /** from 0 when its top reaches the bottom of the window to 1 when its bottom leaves the top */
  through: number;
  /** from 0 when it starts to stick to 1 when it lets go. For something taller than the window */
  held: number;
  /** how far its top is from the top of the window */
  top: number;
  w: number; h: number;
};
type Watch = { el: HTMLElement; top: number; tall: number; was: number; fn(s: Seen): void };

const all = new Set<Watch>();
let w = 0, h = 0, stop: (() => void) | null = null, ro: ResizeObserver | null = null;
function measure() {
  // the small height: a phone's address bar comes and goes without anything jumping
  w = document.documentElement.clientWidth; h = window.innerHeight;
  const y = window.scrollY;
  for (const o of all) { const b = o.el.getBoundingClientRect(); o.top = b.top + y; o.tall = b.height; o.was = NaN; }
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
function run() {
  const y = window.scrollY;
  for (const o of all) {
    const top = o.top - y;
    if (o.was === y) continue;
    // far away: once more at the end of the way, then nothing
    const far = top > h * 1.2 || top + o.tall < -h * 0.2;
    if (far && o.was === Infinity) continue;
    o.was = far ? Infinity : y;
    o.fn({ top, w, h, through: clamp((h - top) / (h + o.tall)), held: o.tall > h ? clamp(-top / (o.tall - h)) : clamp(-top / o.tall) });
  }
}
export function onScroll(el: HTMLElement, fn: (s: Seen) => void): () => void {
  const o: Watch = { el, top: 0, tall: 0, was: NaN, fn };
  all.add(o);
  if (!ro) { ro = new ResizeObserver(measure); ro.observe(document.body); window.addEventListener("resize", measure); }
  measure();
  stop ??= onFrame(run);
  return () => {
    all.delete(o);
    if (all.size) return;
    stop?.(); stop = null; ro?.disconnect(); ro = null; window.removeEventListener("resize", measure);
  };
}
