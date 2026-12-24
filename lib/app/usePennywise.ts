"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Guest, MemberView } from "../accounts/members";
import { canUseFace, showPasskey, signWithFace } from "./face";

type Face = { credentialId: string; challenges: string[] };
export type Code = { code: string; until: number };
/** `telegram` is the bot's name, when we are on Telegram. `imessage` is our number, for whoever was invited there. */
type Seen = MemberView & { telegram?: string; imessage?: string; invitation?: { from?: string; spent?: true } };
export type Invited = { code: string; name: string; until: number };
type Answer = Seen & {
  face?: Face; code?: Code;
  invite?: Invited; question?: string; add?: { address: string };
  /** it only happens once they answer this with their passkey */
  prove?: string; credentialId?: string;
};
/** A text of theirs. The key goes along, so the server knows it when it comes twice.
    So does the payment that was on the screen, so a yes sent again can never mean a newer one. */
export type Text = { text: string; key: string; seen?: string };

class Failed extends Error {
  status: number;
  /** what we say about it, when it is for the person to read */
  said?: string;
  constructor(status: number, said?: string) { super(`${status}`); this.status = status; this.said = said; }
}
export type Body = { do: string; [more: string]: unknown };
const here = () => new URLSearchParams(window.location.search);
/** The invitation this page was opened with. It is behind the #, so it is in nobody's list of addresses. */
export const invitation = () => new URLSearchParams(window.location.hash.slice(1)).get("from");
async function ask(body?: Body, watch = false): Promise<Answer | Guest> {
  const from = invitation(), about = new URLSearchParams();
  if (here().has("imessage")) about.set("imessage", "");
  if (watch) about.set("watch", "");
  const res = await fetch(`/api/account?${about}`, {
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(from && /^[\w-]{1,60}$/.test(from) ? { "X-Invitation": from } : {}) },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    // a face, or an address of their own, can take a while. Anything else is quick or lost.
    signal: AbortSignal.timeout(body?.do.startsWith("face") || body?.do === "add" || body?.do === "limit" ? 180_000 : 30_000),
  });
  if (!res.ok) throw new Failed(res.status, res.status === 422 ? (await res.json()).error : undefined);
  return res.json();
}

const newKey = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const has = (view: Seen, t: Text) => view.lines.some((l) => l.kind === "text" && l.key === t.key);

/** Long enough to see that somebody is typing, short enough not to wait for it. */
const TYPING = 480;

/** The account, live. The server holds the truth; this shows it and passes on what you do. */
export function usePennywise() {
  const [view, setView] = useState<Seen | null>(null);
  /** nobody is signed in here, and what the page may say to them */
  const [guest, setGuest] = useState<Guest["guest"] | null>(null);
  /** they are waiting for money to come in */
  const [watching, setWatching] = useState(false);
  /** a text on its way, shown before the answer comes back */
  const [ghost, setGhost] = useState<Omit<Text, "key"> & { key?: string } | null>(null);
  /** texts that did not go. They stay on the screen until they do. */
  const [unsent, setUnsent] = useState<Text[]>([]);
  /** somebody is looking at the code, waiting for the other phone */
  const [linking, setLinking] = useState(false);
  const [face, setFace] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);

  const show = useCallback((next: Answer | Guest) => {
    if ("guest" in next) { setGuest(next.guest); return setView(null); }
    setGuest(null);
    setView(next);
    // it did arrive: only the answer was lost
    setUnsent((all) => (all.some((t) => has(next, t)) ? all.filter((t) => !has(next, t)) : all));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await ask(undefined, watching);
      if (!busy.current) show(next);
      setProblem(null);
    } catch (e) { setProblem("No connection."); }
  }, [show, watching]);

  useEffect(() => {
    void refresh();
    const back = () => document.visibilityState === "visible" && void refresh();
    // another invitation opened in this tab changes nothing but what is behind the #
    const another = () => void (invitation() && window.location.reload());
    document.addEventListener("visibilitychange", back);
    window.addEventListener("hashchange", another);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("hashchange", another); };
  }, [refresh]);

  // while money is moving, the page could not reach us, or another phone is on this account, look again soon
  const every = problem ? 3_000 : view?.moving ? 700 : linking || watching || view?.linked || view?.me.ready === false ? 2_000 : view ? 8_000 : 0;
  useEffect(() => {
    if (!every) return;
    const t = window.setInterval(() => document.visibilityState === "visible" && void refresh(), every);
    return () => clearInterval(t);
  }, [every, refresh]);

  /** `onNo` is told what we say instead of a notice, where there is a better place for it. */
  const act = useCallback(async (body: Body, shown?: { text: string; key?: string }, onNo?: (why: string) => void): Promise<Answer | null> => {
    if (busy.current) return null;
    busy.current = true;
    if (shown) setGhost(shown);
    try {
      const [next] = await Promise.all([ask(body), new Promise((r) => setTimeout(r, shown ? TYPING : 0))]);
      show(next);
      setProblem(null);
      return next as Answer;
    } catch (e) {
      const status = e instanceof Failed ? e.status : 0, said = e instanceof Failed ? e.said : undefined;
      if (said && onNo) onNo(said);
      else setProblem(said ?? (status === 429 ? "One at a time. Give it a moment." : status === 410 ? "Sign in again." : "No connection."));
      if (status === 410) show({ guest: { invited: false } });
      return null;
    } finally {
      busy.current = false;
      setGhost(null);
    }
  }, [show]);

  // the payment on the screen goes along, so a yes can only be for that one
  const seen = view?.waiting?.id;
  const resend = useCallback(async (mine: Text) => {
    if (await act({ do: "text", ...mine }, mine)) return setUnsent((all) => all.filter((t) => t.key !== mine.key));
    setUnsent((all) => (all.some((t) => t.key === mine.key) ? all : [...all, mine]));
  }, [act]);
  const send = useCallback((text: string) => resend({ text, key: newKey(), seen }), [resend, seen]);
  const link = useCallback(async () => (await act({ do: "link" }))?.code ?? null, [act]);
  const unlink = useCallback(() => act({ do: "unlink" }), [act]);
  const tap = useCallback((does: "yes" | "no", id: string) => act({ do: does, id }, { text: does === "yes" ? "Yes" : "Not now" }), [act]);
  const setLimit = useCallback(async (cents: number) => {
    if (!canUseFace()) return setProblem("This browser has no Face ID or passkeys. Change your limit on your phone.");
    const asked = await act({ do: "limit", cents });
    if (!asked?.prove) return;
    try { await act({ do: "limit", cents, answer: (await showPasskey(asked.prove, asked.credentialId)).answer }); }
    catch { setProblem("Face ID didn't finish. Your limit stays as it was."); }
  }, [act]);

  const useFace = useCallback(async (id: string) => {
    if (!canUseFace()) return setProblem("This browser has no Face ID or passkeys. Try a smaller amount.");
    setFace(true);
    try {
      const asked = (await act({ do: "face ask", id }))?.face;
      if (asked) await act({ do: "face send", id, answers: await signWithFace(asked.credentialId, asked.challenges) });
    } catch { setProblem("Face ID didn't finish. Nothing was sent."); }
    finally { setFace(false); }
  }, [act]);

  return { view, guest, act, setProblem, setWatching, ghost, unsent, face, problem, send, resend, tap, useFace, setLimit, link, unlink, setLinking };
}
export type Pennywise = ReturnType<typeof usePennywise>;
