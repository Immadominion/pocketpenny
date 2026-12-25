"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties, type ReactNode } from "react";
import { follow, pointer, still, whileSeen } from "@/lib/motion/frame";
import type { Look } from "@/lib/looks";
import { FACE_OF, Head, lidAt } from "./Head";
import { MOUTHS, partsOf, poseOf, toward, type Act, type Mouth, type Pose } from "./rig";
import { INK, TONES } from "./shapes";

export type Handle = {
  el: SVGSVGElement | null;
  /** what it does next */
  act(a: Act, mouth?: Mouth): void;
  /** strides taken, for the ones whose legs go with the page */
  stride(n: number): void;
  look(at: { x: number; y: number } | null): void;
  /** how far shut its eyes are, or null to let it blink by itself */
  lids(n: number | null): void;
  turn(left: boolean): void;
};
type Props = { look: Pick<Look, "face" | "metal">; act?: Act; mouth?: Mouth; left?: boolean; size?: number | string; seed?: number; shoes?: string; className?: string; style?: CSSProperties; watch?: boolean;
  /** only the head: no arms, no legs */
  bare?: boolean; children?: ReactNode };

const Shoe = ({ fill }: { fill: string }) => (
  <g stroke={INK} strokeLinejoin="round" strokeLinecap="round">
    <path d="M-20 -30Q-22 -36 -14 -36H4Q9 -36 10 -30Q22 -24 34 -20Q42 -17 42 -8V-2Q42 2 37 2H-17Q-22 2 -22 -4Z" fill="#fff" strokeWidth="6" />
    <path d="M-22 -9H42" strokeWidth="5" fill="none" /><path d="M-19 -30Q-21 -34 -14 -34H3Q8 -34 9 -28L-1 -12H-20Z" fill={fill} strokeWidth="0" /><path d="M10 -30L-1 -12M18 -26L12 -17" strokeWidth="4" fill="none" />
  </g>
);

/** A whole coin, legs and all. It breathes, blinks and watches the pointer by itself. */
export const Someone = forwardRef<Handle, Props>(function Someone({ look, act = "stand", mouth = "smile", left = false, size = 160, seed = 0, shoes = "#F0432A", className = "", style, watch = true, bare = false, children }, ref) {
  const svg = useRef<SVGSVGElement>(null);
  const now = useRef({ act, mouth, left, phase: 0, look: null as { x: number; y: number } | null, lids: null as number | null });
  const first = partsOf(poseOf(act, 0, 0, seed)), skin = TONES[look.metal];

  useImperativeHandle(ref, () => ({
    get el() { return svg.current; },
    act: (a, m) => { now.current.act = a; if (m) now.current.mouth = m; },
    stride: (n) => { now.current.phase = n; },
    look: (at) => { now.current.look = at; },
    lids: (n) => { now.current.lids = n; },
    turn: (l) => { now.current.left = l; },
  }), []);
  useEffect(() => { now.current.act = act; now.current.mouth = mouth; now.current.left = left; }, [act, mouth, left]);

  useEffect(() => {
    const root = svg.current!, q = (n: string) => root.querySelector<SVGElement>(`:scope [data-rig="${n}"]`)!, face = (n: string) => [...root.querySelectorAll<SVGElement>(`[data-part="${n}"]`)];
    const flip = q("flip"), body = q("body"), legL = q("legL"), legR = q("legR"), footL = q("footL"), footR = q("footR"), armL = q("armL"), armR = q("armR"), handL = q("handL"), handR = q("handR");
    const pupils = face("pupil"), lids = face("lid"), lips = face("mouth")[0];
    let pose: Pose = poseOf(now.current.act, seed, 0, seed), said = "", at = { x: 0, y: 0, w: 1 }, looked = 0, eye = [0, 0], blink = 1.5 + (seed % 4), way = now.current.left ? -1 : 1;
    const quiet = still(), rest = FACE_OF[look.metal].rest;
    const draw = () => {
      const p = partsOf(pose);
      body.setAttribute("transform", p.body);
      legL.setAttribute("d", p.legL); legR.setAttribute("d", p.legR); footL.setAttribute("transform", p.footL); footR.setAttribute("transform", p.footR);
      armL.setAttribute("d", p.armL); armR.setAttribute("d", p.armR); handL.setAttribute("transform", p.handL); handR.setAttribute("transform", p.handR);
      flip.setAttribute("transform", `translate(120 0) scale(${way.toFixed(3)} 1) translate(-120 0)`);
    };
    const where = (t: number) => { if (t - looked > 0.16) { const b = root.getBoundingClientRect(); at = { x: b.left + b.width / 2, y: b.top + b.height * 0.4, w: b.width }; looked = t; } };
    const tick = (t: number, dt: number) => {
      const n = now.current, busy = n.act === "run" || n.act === "tiptoe";
      pose = toward(pose, poseOf(n.act, t, n.phase, seed), follow(busy ? 34 : 13, dt));
      way += ((n.left ? -1 : 1) - way) * follow(16, dt);
      draw();
      // eyes: where the pointer is, or where they were told to look
      const to = n.look ?? (watch && pointer.here ? pointer : null);
      let ex = 0, ey = 0;
      if (to) { const dx = to.x - at.x, dy = to.y - at.y, far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / (at.w * 0.6)) * 10; ex = (dx / far) * k * Math.sign(way || 1); ey = (dy / far) * k - 1; }
      else if (busy) ex = 7;
      const e = follow(18, dt);
      eye = [eye[0] + (ex - eye[0]) * e, eye[1] + (ey - eye[1]) * e];
      for (const p of pupils) { const k = Number(p.dataset.r) / 24; p.setAttribute("transform", `translate(${(eye[0] * k).toFixed(2)} ${(eye[1] * k).toFixed(2)})`); }
      if (t > blink + 0.13) blink = t + 2.2 + ((t * 7 + seed * 3) % 3.4);
      const shut = n.lids ?? Math.max(pose.lid, rest, t > blink ? Math.sin(((t - blink) / 0.13) * Math.PI) : 0);
      for (const l of lids) l.setAttribute("transform", `translate(0 ${lidAt(Number(l.dataset.r), shut)})`);
      if (said !== n.mouth) { said = n.mouth; lips.setAttribute("d", MOUTHS[n.mouth]); lips.setAttribute("fill", n.mouth === "grin" || n.mouth === "oh" ? "#7A1420" : "none"); }
    };
    if (quiet) { draw(); return; }
    // nobody moves while nobody can see them
    return whileSeen(root, tick, where);
  }, [seed, watch, look.metal]);

  const hose = { fill: "none", stroke: INK, strokeWidth: 14, strokeLinecap: "round" } as const;
  return (
    <svg ref={svg} viewBox="-40 -60 320 360" aria-hidden className={`someone ${className}`} style={{ width: size, ...style }}>
      <g data-rig="flip" data-bare={bare || undefined} transform={left ? "translate(120 0) scale(-1 1) translate(-120 0)" : undefined}>
        <path data-rig="legL" d={first.legL} {...hose} /><g data-rig="footL" transform={first.footL}><Shoe fill={shoes} /></g>
        <path data-rig="legR" d={first.legR} {...hose} /><g data-rig="footR" transform={first.footR}><Shoe fill={shoes} /></g>
        <g data-rig="body" transform={first.body}><Head look={look} mouth={mouth} /></g>
        <path data-rig="armL" d={first.armL} {...hose} strokeWidth={12} /><path data-rig="armR" d={first.armR} {...hose} strokeWidth={12} />
        {(["handL", "handR"] as const).map((h) => (
          <g key={h} data-rig={h} transform={first[h]}>
            <circle r="16" fill={skin.base} stroke={INK} strokeWidth="6" />
            {h === "handR" && children}
          </g>
        ))}
      </g>
    </svg>
  );
});
