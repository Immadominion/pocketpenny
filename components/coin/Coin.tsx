import type { CSSProperties } from "react";
import type { Look } from "@/lib/looks";

/** Somebody, as a coin. `size` is the coin itself: a hat goes over the edge of it.
    It winks when what it stands in is pointed at, or when it is told to. */
export function Coin({ look, size, wink, className = "", style }: { look: Pick<Look, "face" | "metal">; size: number | string; wink?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <span aria-hidden className={`coin ${className}`} data-wink={wink} style={{ width: size, height: size, ...style }}>
      <img src={`/coin/${look.metal}.webp`} alt="" draggable={false} className="coin-open" />
      <img src={`/coin/${look.metal}-wink.webp`} alt="" draggable={false} className="coin-wink" />
      {look.face !== "smile" && <img src={`/coin/wear/${look.face}.webp`} alt="" draggable={false} />}
    </span>
  );
}
/** Pennywise itself. */
export const PENNYWISE = { face: "smile", metal: "copper" } as const;
