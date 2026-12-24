"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "./demo";
import { MEMBERS } from "../mode";
import { canUseFace, makePasskey, showPasskey, signWithFace } from "./face";
import type { Side } from "./link";
import type { Guest, MemberView } from "./members";

export type Who = Side;
type Face = { make: string } | { credentialId: string; challenges: string[] };
export type Code = { code: string; until: number };
/** `telegram` is the bot's name, when Penny is on Telegram. `imessage` is her number, for whoever was invited there. */
type Seen = View & { telegram?: string; imessage?: string; me?: MemberView["me"]; invitation?: { from?: string; spent?: true } };
export type Invited = { code: string; name: string; until: number };
type Answer = Seen & {
  face?: Face; code?: Code;
  invite?: Invited; question?: string; add?: { address: string };
  /** it only happens once they answer this with their passkey */
  prove?: string; credentialId?: string;
};
/** A text of theirs. The key goes along, so the server knows it when it comes twice.
    So does the payment that was on the screen, so a yes sent again can never mean a newer one. */
export type Text = { from: Who; text: string; key: string; seen?: string };

class Failed extends Error {
  status: number;
  /** what Penny says about it, when it is for the person to read */
  said?: string;
  constructor(status: number, said?: string) { super(`${status}`); this.status = status; this.said = said; }
}
export type Body = { do: string; [more: string]: unknown };
const here = () => new URLSearchParams(window.location.search);
/** The invitation this page was opened with. It is behind the #, so it is in nobody's list of addresses. */
export const invitation = () => new URLSearchParams(window.location.hash.slice(1)).get("from");
async function ask(body?: Body, watch = false): Promise<Answer | Guest> {
  const from = MEMBERS ? invitation() : null, about = new URLSearchParams();
  if (here().has("imessage")) about.set("imessage", "");
  if (watch) about.set("watch", "");
  const res = await fetch(`/api/penny?${about}`, {
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(from && /^[\w-]{1,60}$/.test(from) ? { "X-Penny-Invitation": from } : {}) },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    // a passkey takes a payment of its own to add. Anything else is quick or lost.
    signal: AbortSignal.timeout(body?.do.startsWith("face") || body?.do === "add" ? 180_000 : 30_000),
  });
  if (!res.ok) throw new Failed(res.status, res.status === 422 ? (await res.json()).error : undefined);
  return res.json();
}

const newKey = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const has = (view: Seen, t: Text) => view[t.from].some((l) => l.kind === "text" && l.key === t.key);

/** Long enough to see that Penny is typing, short enough not to wait for it. */
const TYPING = 480;

/** Both chats, live. The server holds the truth; this shows it and passes on what you do. */
export function usePenny() {
  const [view, setView] = useState<Seen | null>(null);
  /** nobody is signed in here, and what the page may say to them */
  const [guest, setGuest] = useState<Guest["guest"] | null>(null);
  /** they are waiting for money to come in */
  const [watching, setWatching] = useState(false);
  /** a text on its way to Penny, shown before the answer comes back */
  const [ghost, setGhost] = useState<Omit<Text, "key"> & { key?: string } | null>(null);
  /** texts that did not go. They stay on the screen until they do. */
  const [unsent, setUnsent] = useState<Text[]>([]);
  /** somebody is looking at the code, waiting for the other phone */
  const [linking, setLinking] = useState(false);
  const [face, setFace] = useState<"making" | "asking" | null>(null);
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
    } catch (e) { setProblem(e instanceof Failed && e.status === 429 ? "Too many people right now. Try again in a minute." : "No connection."); }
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
  const every = problem ? 3_000 : view?.moving ? 700 : linking || watching || view?.linked.leo || view?.linked.maya || view?.me?.ready === false ? 2_000 : view?.me ? 8_000 : 0;
  useEffect(() => {
    if (!every) return;
    const t = window.setInterval(() => document.visibilityState === "visible" && void refresh(), every);
    return () => clearInterval(t);
  }, [every, refresh]);

  /** `onNo` is told what Penny says instead of a notice, where there is a better place for it. */
  const act = useCallback(async (body: Body, shown?: { from: Who; text: string; key?: string }, onNo?: (why: string) => void): Promise<Answer | null> => {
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
      else setProblem(said ?? (status === 429 ? "One at a time. Give it a moment." : status === 410 ? (MEMBERS ? "Sign in again." : "That chat timed out, so here is a new one.") : "No connection."));
      if (MEMBERS && status === 410) show({ guest: { invited: false } });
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
  const send = useCallback((from: Who, text: string) => resend({ from, text, key: newKey(), seen }), [resend, seen]);
  const link = useCallback(async (side: Side) => (await act({ do: "link", side }))?.code ?? null, [act]);
  const unlink = useCallback((side: Side) => act({ do: "unlink", side }), [act]);
  const tap = useCallback((does: "yes" | "no", id: string) => act({ do: does, id }, { from: "leo", text: does === "yes" ? "Yes" : "Not now" }), [act]);
  const setLimit = useCallback(async (cents: number) => {
    const asked = await act({ do: "limit", cents });
    if (!asked?.prove) return;
    try { await act({ do: "limit", cents, answer: (await showPasskey(asked.prove, asked.credentialId)).answer }); }
    catch { setProblem("Face ID didn't finish. Your limit stays as it was."); }
  }, [act]);
  const startOver = useCallback(() => act({ do: "start over" }), [act]);

  const useFace = useCallback(async (id: string) => {
    if (!canUseFace()) return setProblem("This browser has no Face ID or passkeys. Try a smaller amount.");
    setFace("asking");
    let learned = false;
    try {
      let answer = await act({ do: "face ask", id });
      if (answer?.face && "make" in answer.face) {
        const passkey = await makePasskey("Leo");
        setFace("making");
        if (!(await act({ do: "face learn", ...passkey }))) return;
        learned = true;
        setFace("asking");
        answer = await act({ do: "face ask", id });
      }
      if (!answer?.face || "make" in answer.face) return;
      const answers = await signWithFace(answer.face.credentialId, answer.face.challenges);
      await act({ do: "face send", id, answers });
    } catch {
      // some browsers want a fresh tap after the passkey is made
      setProblem(learned ? "Face ID is ready. Tap it once more to send." : "Face ID didn't finish. Nothing was sent.");
    }
    finally { setFace(null); }
  }, [act]);

  return { view, guest, act, setProblem, setWatching, ghost, unsent, face, problem, send, resend, tap, useFace, setLimit, startOver, link, unlink, setLinking };
}
export type Penny = ReturnType<typeof usePenny>;
