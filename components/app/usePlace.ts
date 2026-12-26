"use client";

import { useEffect, useState } from "react";
import { placeOf, type Place } from "@/components/sky/skies";
import type { Look } from "@/lib/looks";

/** The sky to draw. Nothing until the page is theirs, because only their own clock knows. */
export function usePlace(sky: Look["sky"] = "clock"): Place | null {
  const [outside, setOutside] = useState<Place | null>(null);
  useEffect(() => {
    const look = () => setOutside(placeOf("clock"));
    look();
    const t = window.setInterval(look, 60_000);
    return () => clearInterval(t);
  }, []);
  // one they picked is there at once, and never the clock's first
  return sky === "clock" ? outside : outside && sky;
}
