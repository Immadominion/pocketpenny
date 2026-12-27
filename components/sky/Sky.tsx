import type { CSSProperties, ReactNode } from "react";
import { Ink } from "./Ink";
import { Life } from "./Life";
import { PLACES, type Place } from "./skies";

/** A drawn place, with a little weather in front of it. Small ones, on a card, hold still. */
export function Sky({ place, small, page, className = "", children, style }: { place: Place; small?: boolean; /** it is behind words, so what there is to see stands aside */ page?: boolean; className?: string; children?: ReactNode; style?: CSSProperties }) {
  const p = PLACES[place];
  return (
    <div data-ink={p.ink} data-small={small} className={`sky ${className}`} style={style}>
      <div aria-hidden className="sky-things" style={{ background: p.sky }}>
        <Ink name={page ? `${place}-page` : place} first={!small} />
        {!small && p.life && <Life kind={p.life} />}
      </div>
      {children}
    </div>
  );
}
