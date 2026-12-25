"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

type Side = "above" | "below" | "right" | "left";
/** Drawn by hand, pointing at the thing it stands next to. */
const ARROWS: Record<Side, { box: string; line: string; head: string; nod: [number, number]; place: string; order: string }> = {
  above: { box: "0 0 60 74", line: "M14 4C36 14 44 36 36 64", head: "M23 53 36 67 47 51", nod: [0, 7], place: "bottom-[calc(100%+12px)] left-1/2 -translate-x-1/2 flex-col", order: "" },
  below: { box: "0 0 60 74", line: "M14 70C36 60 44 38 36 10", head: "M23 21 36 7 47 23", nod: [0, -7], place: "top-[calc(100%+12px)] left-1/2 -translate-x-1/2 flex-col", order: "order-first" },
  right: { box: "0 0 84 56", line: "M80 12C58 4 30 12 10 38", head: "M11 20 8 41 29 40", nod: [-7, 4], place: "left-[calc(100%+14px)] top-10 flex-row", order: "order-first" },
  left: { box: "0 0 84 56", line: "M4 12C26 4 54 12 74 38", head: "M73 20 76 41 55 40", nod: [7, 4], place: "right-[calc(100%+14px)] top-10 flex-row", order: "" },
};
/** A few words beside the one lit thing. */
export function Tip({ side, children, more, onSkip, className = "" }: { side: Side; children: ReactNode; more?: ReactNode; onSkip?(): void; className?: string }) {
  const a = ARROWS[side], [, , w, h] = a.box.split(" ").map(Number);
  const me = useRef<HTMLDivElement>(null);
  // on a short screen it can be under the edge
  useEffect(() => { const t = window.setTimeout(() => me.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 300); return () => clearTimeout(t); }, []);
  return (
    <div ref={me} role="status" className={`tip enter flex items-center gap-2 ${a.place} ${className}`}>
      <div className={side === "above" || side === "below" ? "text-center" : ""}>
        <p className="text-balance font-display text-[26px] font-semibold leading-[1.08] tracking-[-0.02em]">{children}</p>
        {more && <p className="mt-1.5 text-balance text-[16px] leading-snug text-white/75">{more}</p>}
        {onSkip && <button type="button" onClick={onSkip} className="press mt-1 h-11 px-3 text-[15px] font-bold text-white/70 hover:text-white">Skip</button>}
      </div>
      <svg aria-hidden viewBox={a.box} width={w} height={h} fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className={`tip-arrow shrink-0 ${a.order}`} style={{ "--dx": `${a.nod[0]}px`, "--dy": `${a.nod[1]}px` } as CSSProperties}>
        <path pathLength={1} d={a.line} /><path pathLength={1} d={a.head} />
      </svg>
    </div>
  );
}
