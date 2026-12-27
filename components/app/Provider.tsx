"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Asking } from "@/lib/app/ask";
import type { Draft } from "@/lib/app/draft";
import { pinNext, usePennywise, type Pennywise } from "@/lib/app/usePennywise";

export type SheetName = "send" | "payment" | "add" | "swap" | "out" | "invite" | "telegram" | "imessage" | "ask" | "link" | "save" | "goal" | "regular" | "earns";
/** What is lit for somebody who has just come in. */
export type Lit = "money" | "pay";
export type Saving = { way: "in" | "out"; goal?: string };
type More = {
  sheet: SheetName | null; open(s: SheetName | null): void;
  lit: Lit | null; light(l: Lit | null): void;
  /** what the sheet for sending starts with. Nothing in it: they pick somebody first */
  sending: Draft; payNext(d: Draft): void;
  /** what the sheet for asking starts with */
  asking: Asking; askNext(a: Asking): void;
  /** the payment they want to see all of */
  seen: number | null; see(line: number): void;
  /** which way it goes in or out of savings, and for which goal */
  saving: Saving; saveNext(s: Saving): void;
  /** the goal they are changing. Null: a new one */
  goal: string | null; openGoal(id: string | null): void;
};
const Here = createContext<(Pennywise & More) | null>(null);

const TOUR = "pennywise tour";
/** Where the light starts on the next page. Kept for the tab, because a claim ends on another page. */
export const startTour = (at: Lit) => { try { sessionStorage.setItem(TOUR, at); } catch { /* then there is none */ } };

/** One account for every page of the app, so going from one to another never asks again. */
export function PennywiseProvider({ children }: { children: ReactNode }) {
  const p = usePennywise(), path = usePathname();
  const [sheet, open] = useState<SheetName | null>(null), [lit, setLit] = useState<Lit | null>(null), [sending, setSending] = useState<Draft>({}), [asking, setAsking] = useState<Asking>({}), [seen, setSeen] = useState<number | null>(null), [saving, setSaving] = useState<Saving>({ way: "in" }), [goal, setGoal] = useState<string | null>(null);
  const signedIn = !!p.view;
  useEffect(() => { if (signedIn && path === "/app") try { setLit(sessionStorage.getItem(TOUR) as Lit | null); } catch { /* no tour */ } }, [signedIn, path]);
  const light = useCallback((l: Lit | null) => { setLit(l); try { if (l) sessionStorage.setItem(TOUR, l); else sessionStorage.removeItem(TOUR); } catch { /* nothing to keep */ } }, []);
  // a new one every time, so the sheet knows that it starts again
  const payNext = useCallback((d: Draft) => { setSending({ ...d }); open("send"); }, []);
  const askNext = useCallback((a: Asking) => { setAsking(a); open("ask"); }, []);
  const see = useCallback((line: number) => { setSeen(line); open("payment"); }, []);
  const saveNext = useCallback((s: Saving) => { setSaving({ ...s }); open("save"); }, []);
  const openGoal = useCallback((id: string | null) => { setGoal(id); open("goal"); }, []);
  // whoever signs in next starts from a clean screen
  useEffect(() => { if (p.guest) open(null); }, [p.guest]);
  // right after their card comes the PIN, and the light waits for that. A link to pay somebody goes to Home first
  const [picking, setPicking] = useState(false), { act } = p, noPin = signedIn && !p.view!.me.pin && path !== "/pay";
  useLayoutEffect(() => {
    if (!noPin || !pinNext.is()) return;
    setPicking(true);
    const t = window.setTimeout(() => { pinNext.done(); void act({ do: "new pin" }).then(() => setPicking(false)); });
    return () => clearTimeout(t);
  }, [noPin, act]);
  // a payment that waits for their yes comes up by itself, wherever it was asked for. Once: after that it is up to them
  const waits = p.view?.waiting?.id, shown = useRef<string>(undefined);
  useEffect(() => {
    if (!waits || picking || shown.current === waits || (sheet && sheet !== "send")) return;
    shown.current = waits;
    open("send");
  }, [waits, picking, sheet]);
  // money of another kind came in. That comes up by itself, once for each amount, and by a link. It never pushes away what they are doing
  const swap = p.view?.swap?.much, told = useRef<string>(undefined), busy = picking || !!p.view?.waiting || (!!sheet && sheet !== "add"), [linked, setLinked] = useState(0);
  useEffect(() => {
    const look = () => { if (window.location.hash !== "#swap") return; window.history.replaceState(null, "", window.location.pathname); told.current = undefined; setLinked((n) => n + 1); };
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, [path]);
  useEffect(() => { if (swap && path === "/app" && !busy && told.current !== swap) { told.current = swap; open("swap"); } }, [swap, path, busy, linked]);
  const all = useMemo(() => ({ ...p, sheet, open, lit: picking || swap ? null : lit, light, sending, payNext, asking, askNext, seen, see, saving, saveNext, goal, openGoal }), [p, sheet, lit, picking, swap, light, sending, payNext, asking, askNext, seen, see, saving, saveNext, goal, openGoal]);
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
