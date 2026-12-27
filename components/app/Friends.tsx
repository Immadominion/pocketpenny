"use client";

import { useEffect, useRef } from "react";
import { INK, TONES } from "@/components/cast/shapes";
import { inked } from "@/components/sky/Ink";
import { easeInOut, follow, part, pointer, still, whileSeen } from "@/lib/motion/frame";
import at from "./friends.json";

const BOTH = [["friend", "copper"], ["pal", "violet"]] as const, SIDE = 440;
/** Out from Penny's tin, behind the box, and in at the other one. */
const ROUND = 6.4, GOES = [0.4, 4.6] as const;

/** Penny and a friend with a tin each, and a string between them that goes behind the box. A penny rolls along it. They watch that, or your pointer when it moves. */
export function Friends() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current!, string = root.querySelector<SVGPathElement>("[data-string]")!, coin = root.querySelector<SVGGElement>("[data-coin]")!, them = [...root.querySelectorAll<SVGSVGElement>("[data-friend]")];
    const eyes = them.flatMap((svg, n) => at[BOTH[n][0]].eyes.map(([x, y, r], i) => ({ svg, n, x, y, r, dx: 0, dy: 0, pupil: svg.querySelectorAll("[data-pupil]")[i], lid: svg.querySelectorAll("[data-lid]")[i] })));
    let where: { x: number; y: number; k: number }[] = [], long = 0, size = 0, began = 0;
    // how far apart they are is up to the window
    const lay = () => {
      const o = root.getBoundingClientRect();
      where = them.map((svg) => { const b = svg.getBoundingClientRect(); return { x: b.left, y: b.top, k: b.width / SIDE }; });
      const [a, b] = where.map((w, n) => { const [x, y] = at[BOTH[n][0]].end; return [w.x - o.left + x * w.k, w.y - o.top + y * w.k]; }), wide = b[0] - a[0], low = wide * 0.075;
      string.setAttribute("d", `M${a[0]} ${a[1]}C${a[0] + wide * 0.3} ${a[1] + low} ${b[0] - wide * 0.3} ${b[1] + low} ${b[0]} ${b[1]}`);
      string.style.strokeWidth = `${Math.max(2.2, where[0].k * 5)}`;
      long = string.getTotalLength(); size = where[0].k * 68;
      if (still()) roll(0.14, 1);
    };
    const roll = (way: number, big: number) => { const p = string.getPointAtLength(way * long); coin.setAttribute("transform", `translate(${p.x.toFixed(1)} ${(p.y - size * 0.36).toFixed(1)}) rotate(${((way * long) / (size * 0.36) * 57.3).toFixed(1)}) scale(${((big * size) / 100).toFixed(3)})`); return p; };
    lay();
    const ro = new ResizeObserver(lay);
    ro.observe(root);
    if (still()) return () => ro.disconnect();
    const stop = whileSeen(root, (t, dt) => {
      began ||= t + 0.6;
      const now = Math.max(0, t - began) % ROUND, way = easeInOut(part(now, ...GOES)), p = roll(way, Math.min(part(now, 0, 0.3), 1 - part(now, GOES[1], GOES[1] + 0.2)));
      const o = root.getBoundingClientRect(), mine = pointer.here && performance.now() - pointer.moved < 1_600, to = mine ? [pointer.x, pointer.y] : [o.left + p.x, o.top + p.y - size * 0.36], e = follow(12, dt);
      for (const eye of eyes) {
        const w = where[eye.n], dx = (to[0] - w.x) / w.k - eye.x, dy = (to[1] - w.y) / w.k - eye.y, far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / 160) * eye.r * 0.42;
        eye.dx += ((dx / far) * k - eye.dx) * e; eye.dy += ((dy / far) * k - eye.dy) * e;
        eye.pupil.setAttribute("transform", `translate(${eye.dx.toFixed(2)} ${eye.dy.toFixed(2)})`);
        const blink = (t + eye.n * 1.7) % 4.3, shut = blink < 0.16 ? Math.sin((blink / 0.16) * Math.PI) : 0;
        eye.lid.setAttribute("transform", `translate(0 ${(shut * eye.r * 2.1).toFixed(1)})`);
      }
    });
    return () => { stop(); ro.disconnect(); };
  }, []);
  return (
    <div ref={ref} className="friends">
      <svg className="friends-line"><path data-string fill="none" stroke="#3A1D14" strokeLinecap="round" /><g data-coin><image href={inked("penny")} x="-50" y="-50" width="100" height="100" /></g></svg>
      {BOTH.map(([name, tone], n) => (
        <div key={name} className="friend">
          <img src={inked(name)} alt="" fetchPriority="high" draggable={false} />
          <svg data-friend viewBox={`0 0 ${SIDE} ${SIDE}`}>
            {at[name].eyes.map(([x, y, r], i) => (
              <g key={x}>
                <clipPath id={`${name}${i}`}><circle cx={x} cy={y} r={r - 3} /></clipPath>
                <g clipPath={`url(#${name}${i})`}>
                  <g data-pupil transform={`translate(${(n ? -r : r) * 0.3} 0)`}><circle cx={x} cy={y} r={r * 0.52} fill={INK} /><circle cx={x + r * 0.2} cy={y - r * 0.17} r={r * 0.17} fill="#fff" /></g>
                  <g data-lid><rect x={x - r} y={y - r * 3.2} width={r * 2} height={r * 2.1} fill={TONES[tone].deep} stroke="#3A1D14" strokeWidth="7" /></g>
                </g>
              </g>
            ))}
          </svg>
        </div>
      ))}
    </div>
  );
}
