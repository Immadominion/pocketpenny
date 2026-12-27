"use client";

import { useEffect, useRef, useState } from "react";
import { count, type Cents } from "@/lib/money";

/** The sign for a penny of ours: a p whose bowl is a pocket, on a copper coin. It is as big as the numbers beside it. */
export const Sign = ({ className = "" }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" className={`sign ${className}`}>
    <circle cx="12" cy="12" r="10.8" fill="#E08A4B" stroke="#141210" strokeWidth="2" />
    <path d="M8.7 18.6V6.6h7.1v3.9a3.55 3.55 0 0 1-7.1 0" fill="none" stroke="#141210" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
/** "200", with the sign before it. */
export const P = ({ cents, className = "" }: { cents: Cents; className?: string }) => <span className={`whitespace-nowrap tabular-nums ${className}`}><Sign />{count(cents)}<span className="sr-only"> {Math.abs(cents) === 1 ? "penny" : "pennies"}</span></span>;
/** What a penny is worth, wherever somebody may meet one for the first time. */
export const RATE = "100 pennies = $1";

/** Big money. Pennies, unless it is euros. */
export function Amount({ cents, euros, className = "" }: { cents: Cents; euros?: boolean; className?: string }) {
  if (!euros) return <P cents={cents} className={`amount ${className}`} />;
  const rest = String(Math.abs(cents) % 100).padStart(2, "0");
  return <span className={`amount ${className}`}>€{Math.floor(Math.abs(cents) / 100).toLocaleString("en-US")}{Math.abs(cents) % 100 > 0 && <small>.{rest}</small>}</span>;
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
