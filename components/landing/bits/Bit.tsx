import type { CSSProperties } from "react";
import { INK } from "@/components/cast/shapes";

const SHAPES = {
  plus: "M38 14Q50 8 62 14V38H86Q92 50 86 62H62V86Q50 92 38 86V62H14Q8 50 14 38H38Z",
  ring: "M50 14A36 36 0 1 1 50 86A36 36 0 1 1 50 14ZM50 38A12 12 0 1 0 50 62A12 12 0 1 0 50 38Z",
  blob: "M50 12C74 10 90 28 86 50C90 74 72 90 50 86C26 90 10 72 14 50C10 26 28 14 50 12Z",
  zig: "M10 62Q22 28 34 50T58 50T90 38",
};
/** The small things in the quiet parts. Three shapes, and always the same line around them. */
export function Bit({ kind, fill = "#fff", size = 44, className = "", style }: { kind: keyof typeof SHAPES; fill?: string; size?: number | string; className?: string; style?: CSSProperties }) {
  const o = { stroke: INK, strokeWidth: 7, strokeLinejoin: "round", strokeLinecap: "round" } as const;
  return (
    <svg aria-hidden viewBox="0 0 100 100" className={`bit ${className}`} style={{ width: size, ...style }}>
      {kind === "zig" ? <><path d={SHAPES.zig} fill="none" {...o} strokeWidth="24" /><path d={SHAPES.zig} fill="none" {...o} stroke={fill} strokeWidth="11" /></> : <path d={SHAPES[kind]} fill={fill} fillRule="evenodd" {...o} />}
    </svg>
  );
}
