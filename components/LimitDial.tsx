"use client";

import type { CSSProperties } from "react";

/** The accounts themselves go no higher (MOST_A_DAY in lib/accounts), so neither does this. */
const MOST = 50;
/** "Up to this much a day." The same control on the landing and in the app. */
export function LimitDial({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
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
        max={MOST}
        step={5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Daily limit in dollars"
        aria-valuetext={`$${value} a day`}
        className="limit-dial mt-3"
        style={{ "--fill": value / MOST } as CSSProperties}
      />
    </div>
  );
}
