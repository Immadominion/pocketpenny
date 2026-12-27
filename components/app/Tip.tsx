"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/** Drawn by hand. Its point is where the lit thing ends, however long the words are: under the middle of it, or beside the middle of it. */
const ARROWS = {
  below: { box: [60, 74], line: "M14 70C36 60 44 38 36 10", head: "M23 21 36 7 47 23", point: [36, 5], nod: [0, -7] },
  right: { box: [84, 56], line: "M80 12C58 4 30 12 10 38", head: "M11 20 8 41 29 40", point: [6, 42], nod: [-7, 4] },
} as const;
/** A few words beside the one lit thing. */
export function Tip({ side, children, more, onSkip, nudge = 0 }: { side: keyof typeof ARROWS; children: ReactNode; more?: ReactNode; onSkip?(): void; /** how far the words go to the right, so they stay on the screen */ nudge?: number }) {
  const { box: [w, h], point: [x, y], line, head, nod } = ARROWS[side];
  const me = useRef<HTMLDivElement>(null);
  // on a short screen it can be under the edge
  useEffect(() => { const t = window.setTimeout(() => me.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 300); return () => clearTimeout(t); }, []);
  return (
    <div role="status" className="tip" data-side={side} style={{ "--nudge": `${nudge}px` } as CSSProperties}>
      <svg aria-hidden viewBox={`0 0 ${w} ${h}`} width={w} height={h} fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className="tip-arrow" style={{ left: -x, top: -y, "--dx": `${nod[0]}px`, "--dy": `${nod[1]}px` } as CSSProperties}>
        <path pathLength={1} d={line} /><path pathLength={1} d={head} />
      </svg>
      <div ref={me} className="tip-words">
        <div className="enter">
          <p className="text-balance font-display text-[26px] font-semibold leading-[1.08] tracking-[-0.02em]">{children}</p>
          {more && <p className="mt-1.5 text-balance text-[16px] leading-snug text-white/75">{more}</p>}
          {onSkip && <button type="button" onClick={onSkip} className="press mt-1 h-11 px-3 text-[15px] font-bold text-white/70 hover:text-white">Skip</button>}
        </div>
      </div>
    </div>
  );
}
