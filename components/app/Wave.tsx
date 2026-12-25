import type { CSSProperties } from "react";

/** How loud it was, from start to end. `past` is how much of it has been heard. */
export function Wave({ wave, past = 1, className = "" }: { wave: number[]; past?: number; className?: string }) {
  return <span aria-hidden className={`wave ${className}`}>{wave.map((h, i) => <i key={i} data-past={i / wave.length < past} style={{ "--h": Math.max(0.12, h).toFixed(2) } as CSSProperties} />)}</span>;
}
