"use client";

import { useEffect, useState } from "react";
import { placeOf, type Place } from "@/components/sky/skies";
import type { Look } from "@/lib/looks";

/** The sky to draw. Nothing until the page is theirs, because only their own clock knows. */
export function usePlace(sky: Look["sky"] = "clock"): Place | null {
  const [place, setPlace] = useState<Place | null>(null);
  useEffect(() => {
    setPlace(placeOf(sky));
    if (sky !== "clock") return;
    const t = window.setInterval(() => setPlace(placeOf(sky)), 60_000);
    return () => clearInterval(t);
  }, [sky]);
  return place;
}
