"use client";

import { useEffect, useRef, type CSSProperties } from "react";

/** The accounts themselves go no higher (MOST_A_DAY in lib/accounts), so neither does this. */
const MOST = 50;
/** Only the slider, in whole dollars, five at a time. `onDone` hears where it was let go. */
export function Slide({ value, least = 0, most = MOST, label, onChange, onDone }: { value: number; least?: number; most?: number; label: string; onChange(v: number): void; onDone?(v: number): void }) {
  const it = useRef<HTMLInputElement>(null), done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  // React hears every step on the way as a change. The browser's own says when a finger or a key is done
  useEffect(() => {
    const el = it.current!, end = () => done.current?.(Number(el.value));
    el.addEventListener("change", end);
    return () => el.removeEventListener("change", end);
  }, []);
  return (
    <input
      ref={it}
      type="range"
      min={least}
      max={most}
      step={5}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      aria-valuetext={`$${value} a day`}
      className="limit-dial"
      style={{ "--fill": (value - least) / (most - least) } as CSSProperties}
    />
  );
}
/** "Up to this much a day." */
export function LimitDial({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <p className="tabular-nums tracking-[-0.03em]">
        <span className="text-[52px] font-bold leading-none">${value}</span>
        <span className="ml-2 text-[20px] font-bold text-ink/45">a day</span>
      </p>
      <div className="mt-3"><Slide value={value} label="Daily limit in dollars" onChange={onChange} /></div>
    </div>
  );
}
