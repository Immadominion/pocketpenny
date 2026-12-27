"use client";

import { useEffect, useRef } from "react";
import { INK, TONES } from "@/components/cast/shapes";
import { easeInOut, follow, part, pointer, still, whileSeen } from "@/lib/motion/frame";
import at from "./friends.json";

const LINE = at.string as [number, number][], EYES = at.eyes as [number, number, number][];
/** Where the string is, from one tin to the other. */
function along(k: number): [number, number] {
  const f = k * (LINE.length - 1), i = Math.min(LINE.length - 2, Math.floor(f)), t = f - i, [a, b] = [LINE[i], LINE[i + 1]];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
const COIN = 72, OVER = COIN * 0.36, ROUND = 4.6;
const put = ([x, y]: [number, number], big: number, turn: number) => `translate(${x.toFixed(1)} ${(y - OVER).toFixed(1)}) rotate(${turn.toFixed(1)}) scale(${big.toFixed(3)})`;

/** Penny and a friend on two tins and a string, and a penny rolling over. They watch it, or your pointer when that moves. */
export function Friends() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const root = ref.current!, coin = root.querySelector("[data-coin]")!, pupils = [...root.querySelectorAll<SVGGElement>("[data-pupil]")], lids = [...root.querySelectorAll<SVGGElement>("[data-lid]")];
    if (still()) return;
    const eye = EYES.map(() => [0, 0]);
    let box = { x: 0, y: 0, k: 1 }, began = 0;
    return whileSeen(root, (t, dt) => {
      began ||= t + 0.8;
      const now = Math.max(0, t - began) % ROUND, way = easeInOut(part(now, 0.25, 2.9)), spot = along(way), big = Math.min(part(now, 0, 0.3), 1 - part(now, 2.85, 3.05));
      coin.setAttribute("transform", put(spot, big, way * 420));
      const to = pointer.here && performance.now() - pointer.moved < 1_600 ? [(pointer.x - box.x) / box.k, (pointer.y - box.y) / box.k] : [spot[0], spot[1] - OVER], e = follow(12, dt);
      EYES.forEach(([x, y, r], i) => {
        const dx = to[0] - x, dy = to[1] - y, far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / 160) * r * 0.42;
        eye[i][0] += ((dx / far) * k - eye[i][0]) * e; eye[i][1] += ((dy / far) * k - eye[i][1]) * e;
        pupils[i].setAttribute("transform", `translate(${eye[i][0].toFixed(2)} ${eye[i][1].toFixed(2)})`);
        const blink = (t + (i === 2 ? 1.7 : 0)) % 4.3, shut = blink < 0.16 ? Math.sin((blink / 0.16) * Math.PI) : 0;
        lids[i].setAttribute("transform", `translate(0 ${(shut * r * 2.1).toFixed(1)})`);
      });
    }, () => { const b = root.getBoundingClientRect(); box = { x: b.left, y: b.top, k: b.width / 900 }; });
  }, []);
  return (
    <div className="friends">
      <img src="/ink/friends.svg" alt="" fetchPriority="high" draggable={false} />
      <svg ref={ref} viewBox="0 0 900 700" aria-hidden>
        {EYES.map(([x, y, r], i) => (
          <g key={x}>
            <clipPath id={`eye${i}`}><circle cx={x} cy={y} r={r - 3} /></clipPath>
            <g clipPath={`url(#eye${i})`}>
              <g data-pupil transform={`translate(${i === 2 ? -r * 0.3 : r * 0.3} 0)`}><circle cx={x} cy={y} r={r * 0.52} fill={INK} /><circle cx={x + r * 0.2} cy={y - r * 0.17} r={r * 0.17} fill="#fff" /></g>
              <g data-lid><rect x={x - r} y={y - r * 3.2} width={r * 2} height={r * 2.1} fill={TONES[i === 2 ? "violet" : "copper"].deep} stroke={INK} strokeWidth="7" /></g>
            </g>
          </g>
        ))}
        <g data-coin transform={put(along(0.46), 1, 0)}><image href="/ink/penny.svg" x={-COIN / 2} y={-COIN / 2} width={COIN} height={COIN} /></g>
      </svg>
    </div>
  );
}
