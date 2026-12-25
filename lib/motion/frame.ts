/* One clock for everything that moves on the page, and one place that knows where the pointer is.
   It stops when nobody is listening. Whoever has to measure something does it before anybody writes:
   a measurement after a write makes the browser lay the whole page out again, in the middle of a frame. */

type Tick = (now: number, dt: number) => void;
const on = new Set<Tick>(), looks = new Set<Tick>();
let raf = 0, last = 0;
const run = (now: number) => {
  // after a pause, or in a tab that was away, nothing jumps
  const dt = Math.min(0.05, (now - last) / 1_000);
  last = now;
  for (const f of looks) f(now / 1_000, dt);
  for (const f of on) f(now / 1_000, dt);
  raf = on.size ? requestAnimationFrame(run) : 0;
};
export function onFrame(f: Tick, measure?: Tick): () => void {
  on.add(f);
  if (measure) looks.add(measure);
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(run); }
  return () => { on.delete(f); if (measure) looks.delete(measure); };
}
/** The same, only while this part of the page can be seen. */
export function whileSeen(el: Element, f: Tick, measure?: Tick, rootMargin = "120px"): () => void {
  let off = () => {};
  const io = new IntersectionObserver(([e]) => { off(); off = e.isIntersecting ? onFrame(f, measure) : () => {}; }, { rootMargin });
  io.observe(el);
  return () => { io.disconnect(); off(); };
}

export const pointer = { x: 0, y: 0, here: false, moved: 0 };
if (typeof window !== "undefined") {
  const at = (e: PointerEvent) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.here = true; pointer.moved = performance.now(); };
  window.addEventListener("pointermove", at, { passive: true });
  window.addEventListener("pointerdown", at, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { pointer.here = false; });
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** How far through a stretch, from 0 to 1. */
export const part = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
export const easeOut = (k: number) => 1 - (1 - k) ** 3;
export const easeInOut = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
/** The same easing whatever the screen's speed. */
export const follow = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
