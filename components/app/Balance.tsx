"use client";

import { useEffect, useRef, useState } from "react";
import { REAL } from "@/lib/mode";
import { eurExact, usdExact, type Cents } from "@/lib/money";

/** The balance counts to its new value. A second change picks up from wherever
    the first one has got to. */
export function Balance({ cents, euros = 0 }: { cents: Cents; euros?: Cents }) {
  const [shown, setShown] = useState(cents);
  const current = useRef(cents);

  useEffect(() => {
    const from = current.current;
    if (from === cents) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = cents;
      setShown(cents);
      return;
    }
    const t0 = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      const k = Math.min(1, Math.max(0, now - t0) / 420);
      current.current = Math.round(from + (cents - from) * (1 - (1 - k) ** 3));
      setShown(current.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [cents]);

  return (
    <div className="px-5">
      <p className="text-[16px] leading-none text-ink/55">{REAL ? "Balance" : "Practice money"}</p>
      <p className="mt-2 flex items-baseline gap-1.5 text-night">
        <span className="app-balance font-bold tracking-[-0.04em] tabular-nums" aria-live="polite" aria-atomic>
          {usdExact(shown)}
        </span>
        <span className="text-[22px] font-bold tracking-[-0.02em]">USD</span>
        {euros > 0 && <span className="ml-auto text-[22px] font-bold tracking-[-0.02em] tabular-nums">{eurExact(euros)}</span>}
      </p>
    </div>
  );
}
