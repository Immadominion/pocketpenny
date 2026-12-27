"use client";

import { useEffect, useRef } from "react";

/* What moves in a sky: birds that get out of your way, and snow you can push around. */
type Kind = "birds" | "snow";
type Thing = { x: number; y: number; z: number; vx: number; vy: number; t: number };

export function Life({ kind, seed = 1 }: { kind: Kind; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, last = 0, on = false, all: Thing[] = [];
    const at = { x: -9_999, y: -9_999 };
    let n = seed * 7_919;
    const rnd = () => ((n = (n * 48_271) % 2_147_483_647) / 2_147_483_647);

    const fill = () => {
      const count = kind === "birds" ? 3 : Math.min(60, Math.round((w * h) / 12_000));
      all = Array.from({ length: count }, (_, i) => {
        const z = 0.35 + rnd() * 0.65;
        // birds go together, in a loose line
        if (kind === "birds") return { x: w * 0.12 + i * 34 + rnd() * 26, y: h * 0.3 + Math.abs(i - 2) * 13 + rnd() * 12, z: 0.7 + rnd() * 0.35, vx: 17, vy: 0, t: rnd() * 6 };
        return { x: rnd() * w, y: rnd() * h, z, vx: 0, vy: 0, t: rnd() * 6 };
      });
    };
    const size = () => {
      const r = Math.min(2, window.devicePixelRatio || 1), b = c.getBoundingClientRect();
      if (Math.round(b.width) === w && Math.round(b.height) === h) return;
      w = Math.round(b.width); h = Math.round(b.height);
      c.width = w * r; c.height = h * r;
      g.setTransform(r, 0, 0, r, 0, 0);
      fill();
      if (!on) draw(0);
    };

    const draw = (dt: number) => {
      g.clearRect(0, 0, w, h);
      if (kind === "birds") {
        g.strokeStyle = "#17140f"; g.lineCap = "round"; g.lineJoin = "round";
        for (const b of all) {
          const d = Math.hypot(b.x - at.x, b.y - at.y);
          if (d < 90) { b.vy -= 210 * dt; b.vx += 90 * dt; }
          b.vx += (17 - b.vx) * dt * 0.6; b.vy += (0 - b.vy) * dt * 0.9;
          b.t += dt * (5 + Math.abs(b.vy) * 0.12); b.x += b.vx * dt; b.y += b.vy * dt + Math.sin(b.t * 0.21) * 0.06;
          if (b.x > w + 40) { b.x = -40 - rnd() * 60; b.y = h * (0.2 + rnd() * 0.24); }
          if (b.y < 10) b.y = 10;
          const s = 7 * b.z, f = Math.sin(b.t) * s * 0.55;
          g.globalAlpha = 1; g.lineWidth = 2.2 * b.z;
          g.beginPath(); g.moveTo(b.x - s, b.y - f); g.quadraticCurveTo(b.x - s * 0.4, b.y - s * 0.32 - f * 0.2, b.x, b.y); g.quadraticCurveTo(b.x + s * 0.4, b.y - s * 0.32 - f * 0.2, b.x + s, b.y - f); g.stroke();
        }
      }
      if (kind === "snow") {
        g.fillStyle = "#fff";
        for (const f of all) {
          const d = Math.hypot(f.x - at.x, f.y - at.y);
          if (d < 80) { f.vx += ((f.x - at.x) / (d + 8)) * 190 * dt; f.vy += ((f.y - at.y) / (d + 8)) * 120 * dt; }
          f.vx *= 1 - dt * 1.6; f.vy *= 1 - dt * 1.6; f.t += dt;
          f.x += (f.vx + Math.sin(f.t * 0.9) * 9) * dt; f.y += (f.vy + 16 + f.z * 22) * dt;
          if (f.y > h + 6) { f.y = -6; f.x = rnd() * w; }
          if (f.x > w + 6) f.x = -6; if (f.x < -6) f.x = w + 6;
          g.globalAlpha = 0.45 + f.z * 0.5; g.beginPath(); g.arc(f.x, f.y, 0.9 + f.z * 2, 0, 7); g.fill();
        }
      }
      g.globalAlpha = 1;
    };

    const tick = (now: number) => { draw(Math.min(0.05, (now - last) / 1_000 || 0)); last = now; raf = requestAnimationFrame(tick); };
    const go = (yes: boolean) => { if (still || yes === on) return; on = yes; if (yes) { last = performance.now(); raf = requestAnimationFrame(tick); } else cancelAnimationFrame(raf); };
    const seen = new IntersectionObserver(([e]) => go(e.isIntersecting)), sized = new ResizeObserver(size);
    const move = (e: PointerEvent) => { const b = c.getBoundingClientRect(); at.x = e.clientX - b.left; at.y = e.clientY - b.top; };
    size(); draw(0);
    seen.observe(c); sized.observe(c);
    window.addEventListener("pointermove", move, { passive: true });
    return () => { go(false); cancelAnimationFrame(raf); seen.disconnect(); sized.disconnect(); window.removeEventListener("pointermove", move); };
  }, [kind, seed]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}
