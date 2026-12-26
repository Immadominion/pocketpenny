import type { CSSProperties, ReactNode } from "react";
import { Life } from "./Life";
import { PLACES, type Place } from "./skies";
import { Wall } from "./Wall";

/** A painted wall, with weather in front of it. Small ones, on a card, hold still. */
export function Sky({ place, small, low, className = "", children, style }: { place: Place; small?: boolean; low?: boolean; className?: string; children?: ReactNode; style?: CSSProperties }) {
  const p = PLACES[place];
  return (
    <div
      data-ink={p.ink}
      data-small={small}
      data-low={low}
      className={`sky ${className}`}
      style={style}
    >
      <div aria-hidden className="sky-things" style={{ background: `linear-gradient(180deg, ${p.sky[0]} 0%, ${p.sky[1]} 38%, ${p.sky[2]} 68%, ${p.sky[3]} 84%)` }}>
        <Wall name={p.wall} small={small} first={!small} />
        {!small && p.life !== "none" && <Life kind={p.life} />}
      </div>
      {children}
    </div>
  );
}
