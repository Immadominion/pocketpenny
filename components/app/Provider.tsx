"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Who } from "@/lib/app/draft";
import { usePennywise, type Pennywise } from "@/lib/app/usePennywise";

export type SheetName = "add" | "out" | "invite" | "chat";
/** What is lit for somebody who has just come in. */
export type Lit = "money" | "pay";
type More = {
  sheet: SheetName | null; open(s: SheetName | null): void;
  lit: Lit | null; light(l: Lit | null): void;
  /** who the box should be open for when Home is next on the screen */
  next: Who | "new" | null; payNext(w: Who | "new" | null): void;
};
const Here = createContext<(Pennywise & More) | null>(null);

const TOUR = "pennywise tour";
/** Where the light starts on the next page. Kept for the tab, because a claim ends on another page. */
export const startTour = (at: Lit) => { try { sessionStorage.setItem(TOUR, at); } catch { /* then there is none */ } };

/** One account for every page of the app, so going from one to another never asks again. */
export function PennywiseProvider({ children }: { children: ReactNode }) {
  const p = usePennywise(), router = useRouter(), path = usePathname();
  const [sheet, open] = useState<SheetName | null>(null), [lit, setLit] = useState<Lit | null>(null), [next, setNext] = useState<Who | "new" | null>(null);
  const signedIn = !!p.view;
  useEffect(() => { if (signedIn && path === "/app") try { setLit(sessionStorage.getItem(TOUR) as Lit | null); } catch { /* no tour */ } }, [signedIn, path]);
  const light = useCallback((l: Lit | null) => { setLit(l); try { if (l) sessionStorage.setItem(TOUR, l); else sessionStorage.removeItem(TOUR); } catch { /* nothing to keep */ } }, []);
  const payNext = useCallback((w: Who | "new" | null) => { setNext(w); if (w) router.push("/app"); }, [router]);
  // whoever signs in next starts from a clean screen
  useEffect(() => { if (p.guest) { open(null); setNext(null); } }, [p.guest]);
  const all = useMemo(() => ({ ...p, sheet, open, lit, light, next, payNext }), [p, sheet, lit, light, next, payNext]);
  return <Here.Provider value={all}>{children}</Here.Provider>;
}
export function useHere() {
  const p = useContext(Here);
  if (!p) throw new Error("outside the app");
  return p;
}
/** For what is only drawn when somebody is in. */
export function useMine() {
  const p = useHere();
  return { ...p, view: p.view!, me: p.view!.me };
}
