"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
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

type Offer = Event & { prompt(): Promise<void> };
let offer: Offer | null = null;
const heard = new Set<() => void>(), changed = (o: Offer | null) => { offer = o; heard.forEach((f) => f()); };
// a browser offers it once, early, and never again if nobody was listening
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); changed(e as Offer); });
  window.addEventListener("appinstalled", () => changed(null));
}
/** Puts it among their other apps, or nothing where the browser cannot. */
export function useInstall() {
  const now = useSyncExternalStore((f) => { heard.add(f); return () => heard.delete(f); }, () => offer, () => null);
  return now && (() => void now.prompt().finally(() => changed(null)));
}
