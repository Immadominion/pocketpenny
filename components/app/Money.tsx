"use client";

import { useEffect, useRef, useState } from "react";
import type { Cents } from "@/lib/money";

/** Big money, with quiet cents. */
export function Amount({ cents, sign = "$", className = "", always }: { cents: Cents; sign?: string; className?: string; always?: boolean }) {
  const whole = Math.floor(Math.abs(cents) / 100).toLocaleString("en-US"), rest = String(Math.abs(cents) % 100).padStart(2, "0");
  return <span className={`amount ${className}`}>{sign}{whole}{(always || Math.abs(cents) % 100 > 0) && <small>.{rest}</small>}</span>;
}

/** Counts to its new value. A second change goes on from wherever the first one has got to. */
export function useCount(cents: Cents) {
  const [shown, setShown] = useState(cents), now = useRef(cents);
  useEffect(() => {
    const from = now.current;
    if (from === cents) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { now.current = cents; return setShown(cents); }
    const t0 = performance.now();
    let raf = requestAnimationFrame(function tick(t) {
      const k = Math.min(1, Math.max(0, t - t0) / 520);
      now.current = Math.round(from + (cents - from) * (1 - (1 - k) ** 3));
      setShown(now.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [cents]);
  return shown;
}
