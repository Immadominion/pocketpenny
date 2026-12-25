"use client";

import { useMemo } from "react";
import qrcode from "qrcode-generator";
import { Coin } from "@/components/coin/Coin";
import type { Look } from "@/lib/looks";

/** A link that a camera can read, with whoever it leads to in the middle. That hides a little of it, so it is written with room to spare. */
export function Qr({ text, look, className = "" }: { text: string; look: Look; className?: string }) {
  const { n, d } = useMemo(() => {
    const q = qrcode(0, "H");
    q.addData(text);
    q.make();
    const n = q.getModuleCount(), hole = Math.floor(n * 0.13), mid = (n - 1) / 2;
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
      if (q.isDark(y, x) && !(Math.hypot(x - mid, y - mid) <= hole)) d += `M${x} ${y}h1v1h-1z`;
    return { n, d };
  }, [text]);
  return (
    <span role="img" aria-label="A code for their camera" className={`relative block bg-white ${className}`}>
      <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} shapeRendering="crispEdges" className="block h-full w-full"><path d={d} fill="#0a0a0a" /></svg>
      <Coin look={look} size="21%" className="!absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ aspectRatio: "1", height: "auto" }} />
    </span>
  );
}
