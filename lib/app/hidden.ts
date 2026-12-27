"use client";

import { useSyncExternalStore } from "react";

/* Somebody may be looking over their shoulder. Kept on this device, for every number on the first page. */
const KEY = "pennywise hide", all = new Set<() => void>();
const is = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const watch = (tell: () => void) => { all.add(tell); return () => void all.delete(tell); };
const turn = () => { try { if (is()) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "1"); } catch { /* then it shows */ } all.forEach((tell) => tell()); };
export const useHidden = () => [useSyncExternalStore(watch, is, () => false), turn] as const;
