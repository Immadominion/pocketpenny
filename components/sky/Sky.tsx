import type { CSSProperties, ReactNode } from "react";
import { Life } from "./Life";
import { PLACES, type Place } from "./skies";

const CLOUD = "M4 38C-1 30 5 21 15 21 17 10 29 5 38 11 44 1 62-1 70 9c9-4 20 1 22 11 11 0 17 10 12 18Z";
/** Where each cloud is, how big, and how long it takes to cross. */
const CLOUDS = [[8, 20, 1.5, 210], [58, 11, 1, 260], [36, 40, 0.7, 330], [82, 33, 1.25, 240]];

/** A painted place, with weather in it. Small ones, on a card, hold still. */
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
        {p.sun && <span className="sky-sun" style={{ left: `${p.sun[0]}%`, top: `${p.sun[1]}%`, "--sun": p.sun[2] } as CSSProperties} />}
        {p.life === "stars" && <span className="sky-moon" />}
        {p.bow && <span className="sky-bow" />}
        {!small && p.life !== "none" && <Life kind={p.life} />}
        {p.clouds > 0 && CLOUDS.slice(0, small ? 2 : 4).map(([x, y, k, s], i) => (
          <svg key={i} viewBox="0 0 108 38" className="sky-cloud" style={{ top: `${y}%`, width: `calc(var(--cloud) * ${k})`, opacity: p.clouds * (0.95 - i * 0.12), animationDuration: `${s}s`, animationDelay: `${(-s * x) / 100}s`, "--x": `${x}%` } as CSSProperties}>
            <path d={CLOUD} fill="#fff" />
          </svg>
        ))}
        <span className="sky-land" style={{ backgroundImage: `url(${p.land})` }} />
        {p.night && <span className="sky-land sky-night" style={{ background: p.night, maskImage: `url(${p.land})`, WebkitMaskImage: `url(${p.land})` }} />}
      </div>
      {children}
    </div>
  );
}
