"use client";

import { useEffect, useRef, useState, type PointerEvent as Press } from "react";
import { MARKS, labelOf, listed } from "../marks";

type Body = { x: number; y: number; vx: number; vy: number; a: number; va: number; r: number };
/** Every app a name can come from, dropped in a heap. Pick one up and throw it. */
export default function Stickers({ on }: { on: string[] }) {
  const root = useRef<HTMLElement>(null), floor = useRef<HTMLDivElement>(null), els = useRef<(HTMLButtonElement | null)[]>([]);
  const all = useRef<Body[]>([]), held = useRef<{ i: number; x: number; y: number; t: number } | null>(null), wake = useRef(() => {});
  const [still, setStill] = useState(false), [name, setName] = useState<string | null>(null);

  // when its end is in view it waits there, and the next part opens over it
  useEffect(() => {
    const el = root.current!, put = () => { el.style.top = `${Math.min(0, window.innerHeight - el.offsetHeight)}px`; };
    const ro = new ResizeObserver(put);
    ro.observe(el); window.addEventListener("resize", put);
    return () => { ro.disconnect(); window.removeEventListener("resize", put); };
  }, []);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setStill(true);
    const box = floor.current!;
    let w = 0, h = 0, raf = 0, last = 0, begun = false, quiet = 0;
    const size = () => {
      const b = box.getBoundingClientRect(), r = Math.max(31, Math.min(58, b.width / 21));
      w = b.width; h = b.height;
      box.style.setProperty("--r", `${r}px`);
      if (!all.current.length) all.current = MARKS.map((_, i) => ({ x: r + ((i * 0.618) % 1) * (w - 2 * r), y: -r - i * r * 0.9, vx: (Math.random() - 0.5) * 160, vy: 0, a: (Math.random() - 0.5) * 50, va: (Math.random() - 0.5) * 120, r }));
      for (const b of all.current) { b.r = r; b.x = Math.min(w - r, Math.max(r, b.x)); }
      wake.current();
    };
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1_000 || 0.016), S = 3, d = dt / S, bs = all.current;
      last = now;
      for (let s = 0; s < S; s++) {
        bs.forEach((b, i) => {
          if (held.current?.i === i) return;
          b.vy += 2_300 * d; b.x += b.vx * d; b.y += b.vy * d; b.a += b.va * d;
          if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.35; } else if (b.x > w - b.r) { b.x = w - b.r; b.vx = -Math.abs(b.vx) * 0.35; }
          if (b.y > h - b.r) { b.y = h - b.r; b.vy = b.vy > 90 ? -b.vy * 0.22 : 0; b.vx *= 1 - 5 * d; b.va = (b.vx / b.r) * 57; }
        });
        for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
          const a = bs[i], b = bs[j], dx = b.x - a.x, dy = b.y - a.y, far = (a.r + b.r) * 0.97, q = dx * dx + dy * dy;
          if (q >= far * far || !q) continue;
          const l = Math.sqrt(q), nx = dx / l, ny = dy / l, over = far - l, ha = held.current?.i === i, hb = held.current?.i === j;
          if (!ha) { a.x -= nx * over * (hb ? 1 : 0.5); a.y -= ny * over * (hb ? 1 : 0.5); }
          if (!hb) { b.x += nx * over * (ha ? 1 : 0.5); b.y += ny * over * (ha ? 1 : 0.5); }
          const v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (v > 0) continue;
          const k = v * 0.58, t = ((b.vx - a.vx) * -ny + (b.vy - a.vy) * nx) * 0.05;
          if (!ha) { a.vx += k * nx - t * ny; a.vy += k * ny + t * nx; a.va += t * 0.5; }
          if (!hb) { b.vx -= k * nx - t * ny; b.vy -= k * ny + t * nx; b.va += t * 0.5; }
        }
      }
      let moving = !!held.current;
      bs.forEach((b, i) => {
        b.va *= 1 - 1.6 * dt; b.vx *= 1 - 0.3 * dt;
        if (Math.abs(b.vx) + Math.abs(b.vy) > 26) moving = true;
        const el = els.current[i];
        if (el) el.style.transform = `translate3d(${(b.x - b.r).toFixed(1)}px,${(b.y - b.r).toFixed(1)}px,0) rotate(${b.a.toFixed(1)}deg)`;
      });
      quiet = moving ? 0 : quiet + dt;
      raf = quiet > 0.6 ? 0 : requestAnimationFrame(tick);
    };
    wake.current = () => { quiet = 0; if (begun && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const ro = new ResizeObserver(size), io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !begun) { begun = true; box.dataset.on = "true"; wake.current(); } }, { threshold: 0.35 });
    ro.observe(box); io.observe(box);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); wake.current = () => {}; };
  }, []);

  const at = (e: Press) => { const b = floor.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const grab = (e: Press, i: number) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = { i, ...at(e), t: e.timeStamp }; setName(labelOf(MARKS[i])); wake.current(); };
  const pull = (e: Press) => {
    const k = held.current, b = k && all.current[k.i];
    if (!k || !b) return;
    const p = at(e), dt = Math.max(8, e.timeStamp - k.t) / 1_000, cap = (v: number) => Math.max(-2_600, Math.min(2_600, v));
    b.vx = b.vx * 0.4 + cap((p.x - k.x) / dt) * 0.6; b.vy = b.vy * 0.4 + cap((p.y - k.y) / dt) * 0.6; b.va = b.vx * 0.35;
    b.x += p.x - k.x; b.y += p.y - k.y;
    held.current = { i: k.i, ...p, t: e.timeStamp };
  };
  const drop = () => { held.current = null; wake.current(); };

  return (
    <section ref={root} id="apps" className="apps">
      <div className="pointer-events-none relative z-[1] mx-auto max-w-6xl px-5 text-center">
        <h2 className="big mx-auto max-w-[13ch] text-[clamp(46px,8.4vw,132px)]">If they have a username, you can pay them.</h2>
        <p className="mx-auto mt-6 max-w-[36ch] text-balance text-[clamp(18px,1.7vw,21px)] font-medium leading-snug text-ink/60">{on.length ? `${listed(on)} ${on.length > 1 ? "work" : "works"} today. The rest are on their way.` : "They're switched on one at a time."} <span aria-live="polite" className="text-ink">{name && !on.some((a) => name === listed([a])) ? `Even ${name}.` : ""}</span></p>
      </div>
      <div ref={floor} data-still={still} className="stickers">
        {MARKS.map((m, i) => (
          <button key={m} ref={(el) => { els.current[i] = el; }} type="button" aria-label={labelOf(m)} onPointerDown={(e) => grab(e, i)} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop} onFocus={() => setName(labelOf(m))} onClick={(e) => { if (e.detail === 0) { const b = all.current[i]; if (b) { b.vy = -900; b.vx = (Math.random() - 0.5) * 700; wake.current(); } } }} className="sticker">
            <img src={`/apps/${m}.svg`} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </section>
  );
}
