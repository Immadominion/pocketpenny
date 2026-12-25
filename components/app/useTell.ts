"use client";

import { useCallback, useEffect, useState } from "react";
import { canPush, needsHomeScreen, pushOff, pushOn, pushState } from "@/lib/app/push";

/** Whether this phone or computer is told when something happens. "home": an iPhone only does it for what is on its home screen. */
export type Telling = "on" | "off" | "never" | "home" | "cannot";
export function useTell() {
  const [telling, setTelling] = useState<Telling | null>(null), [busy, setBusy] = useState(false);
  const look = useCallback(async () => setTelling(needsHomeScreen() ? "home" : !canPush() ? "cannot" : await pushState()), []);
  useEffect(() => { void look(); }, [look]);
  // straight from the tap, because that is the only time a browser asks
  const turn = useCallback(async (on: boolean) => { setBusy(true); await (on ? pushOn() : pushOff()); await look(); setBusy(false); }, [look]);
  return { telling, busy, turn };
}
