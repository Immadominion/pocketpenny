"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

const RiveHand = dynamic(() => import("./RiveHand"), { ssr: false });

/* The hand weighs a megabyte on the way here, so it is only fetched where it shows: with a mouse, and
   after everything the page needs. A phone never asks for it. */
export default function RiveCursor() {
  const [hand, setHand] = useState<{ from: { x: number; y: number } | null } | null>(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduce) return; // leave the native cursor in place

    let at: { x: number; y: number } | null = null, timer = 0;
    const onMove = (e: PointerEvent) => { at = { x: e.clientX, y: e.clientY }; };
    const fetchIt = () => { timer = window.setTimeout(() => setHand({ from: at }), 300); };
    window.addEventListener("pointermove", onMove, { passive: true });
    if (document.readyState === "complete") fetchIt();
    else window.addEventListener("load", fetchIt, { once: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("load", fetchIt);
      clearTimeout(timer);
    };
  }, []);

  return hand && <RiveHand from={hand.from} />;
}
