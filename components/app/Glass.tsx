import type { CSSProperties } from "react";
import { inked } from "@/components/sky/Ink";
import type { Cents } from "@/lib/money";

/** How many coins say this much: one for the first pennies, and full at about a hundred dollars. */
const coinsFor = (cents: Cents) => (cents <= 0 ? 0 : Math.min(26, Math.ceil(Math.sqrt(cents) / 3.9)));
/** Rows of coins, each lying in the gaps of the one under it. */
const spot = (i: number) => {
  const perTwo = 9, two = Math.floor(i / perTwo), at = i % perTwo, low = at < 5, row = two * 2 + (low ? 0 : 1), x = low ? at : at - 5 + 0.5;
  // no two lie quite the same way
  return { left: `${7 + x * 17.4 + ((i * 7) % 5) * 0.5}%`, bottom: `${3 + row * 12.4 + ((i * 3) % 4) * 0.5}%`, "--turn": `${((i * 53) % 50) - 25}deg`, "--fall": `${(i % 5) * 0.045}s` } as CSSProperties;
};
export function Glass({ cents, className = "" }: { cents: Cents; className?: string }) {
  const n = coinsFor(cents);
  return (
    <span aria-hidden className={`jar ${className}`}>
      <span className="jar-glass">{Array.from({ length: n }, (_, i) => <img key={i} src={inked("penny")} alt="" className="jar-coin" style={spot(i)} draggable={false} />)}</span>
      <img src={inked("jar")} alt="" className="jar-ink" draggable={false} />
    </span>
  );
}
