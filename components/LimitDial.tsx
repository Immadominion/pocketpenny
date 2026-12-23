"use client";

import type { CSSProperties } from "react";

/** "Up to this much a day." The same control on the landing and in the app. */
export function LimitDial({
  value,
  onChange,
  max = 200,
  step = 10,
}: {
  value: number;
  onChange: (v: number) => void;
  max?: number;
  step?: number;
}) {
  return (
    <div>
      <p className="tabular-nums tracking-[-0.03em]">
        <span className="text-[52px] font-bold leading-none">${value}</span>
        <span className="ml-2 text-[20px] font-bold text-ink/45">a day</span>
      </p>
      <input
        type="range"
        min={0}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Daily limit in dollars"
        aria-valuetext={`$${value} a day`}
        className="limit-dial mt-3"
        style={{ "--fill": value / max } as CSSProperties}
      />
    </div>
  );
}
