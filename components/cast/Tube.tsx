import type { SVGProps } from "react";
import { INK } from "./shapes";

const PAINT = { blue: ["#083AAE", "#0B4FE0", "#8FB4FF"], yellow: ["#E09200", "#FFC42E", "#FFF0C2"] } as const;
/** The blue line that goes all the way down the front page. Four strokes make it look blown up. On blue it is yellow. */
export function Tube({ d, w, shine = true, paint = "blue", ...g }: { d: string; w: number; shine?: boolean; paint?: keyof typeof PAINT } & SVGProps<SVGGElement>) {
  const [deep, base, light] = PAINT[paint];
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" {...g}>
      <path d={d} stroke={INK} strokeWidth={w * 1.13} />
      <path d={d} stroke={deep} strokeWidth={w} />
      <path d={d} stroke={base} strokeWidth={w * 0.82} transform={`translate(${-w * 0.055} ${-w * 0.065})`} />
      {shine && <path d={d} stroke={light} strokeWidth={w * 0.1} strokeDasharray={`${w * 2.6} ${w * 0.42} ${w * 0.02} ${w * 1.9}`} transform={`translate(${-w * 0.2} ${-w * 0.22})`} />}
    </g>
  );
}

/** An @ in one line. Its tail goes on down, this far across. */
export const TAIL_AT = 0.728;
export const AT_BOWL = "M654 500A154 154 0 1 1 346 500A154 154 0 1 1 654 500Z";
export const AT_LINE = "M654 352V566A103 103 0 0 0 860 566V500A360 360 0 0 0 140 500A360 360 0 0 0 500 860";
export const AT_TAIL = `${AT_LINE}C560 860 600 842 652 852C704 862 728 912 728 980V5000`;
