import type { CSSProperties } from "react";
import { Head } from "@/components/cast/Head";
import type { Look } from "@/lib/looks";

/** Somebody's head, on its own. `size` is the coin itself: a hat goes over the edge of it.
    It winks when what it stands in is pointed at, or when it is told to. */
export function Coin({ look, size, wink, className = "", style }: { look: Pick<Look, "face" | "metal">; size: number | string; wink?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <span aria-hidden className={`coin ${className}`} data-wink={wink} style={{ width: size, height: size, ...style }}>
      <svg viewBox="36 36 168 168"><Head look={look} /></svg>
    </span>
  );
}
/** Pocketpenny itself. */
export const PENNYWISE = { face: "smile", metal: "copper" } as const;
