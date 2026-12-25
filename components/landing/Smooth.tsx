"use client";

import Lenis from "lenis";
import { useEffect } from "react";
import { onFrame, still } from "@/lib/motion/frame";

/** The wheel glides instead of stepping. A finger scrolls the way the phone already does,
    and whoever asked for less motion gets the plain thing. */
export function Smooth() {
  useEffect(() => {
    if (still()) return;
    const lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 0.95, anchors: { offset: 0, duration: 1.5 } });
    const off = onFrame((t) => lenis.raf(t * 1_000));
    return () => { off(); lenis.destroy(); };
  }, []);
  return null;
}
