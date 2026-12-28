"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appOf, type Handle } from "../handles";
import type { Look } from "../looks";
import { canUseFace, makePasskey, showPasskey, signWithFace } from "./face";
import type { Code, Every, Guest, Invited, MoneyLine, Said, View } from "./types";

type Face = { credentialId: string; challenges: string[] };
type Stranger = { guest: Guest; question?: string; slip?: string; go?: string; sent?: true };
type Answer = View & {
  face?: Face; code?: Code;
  invite?: Invited; /** the end of a link for being paid */ made?: string; question?: string; slip?: string; add?: { address: string };
  /** it only happens once they answer this with their passkey */
  prove?: string; credentialId?: string;
  /** that PIN was wrong, and how many tries are left */
  left?: number;
  /** where they show who they are, or that a code is in their mail */
  go?: string; sent?: true;
};
class Failed extends Error {
  status: number;
  /** what we say about it, when it is for the person to read */
  said?: string;
  /** what one of their passkeys has to answer first */
  asks?: Asks;
  constructor(status: number, said?: string, asks?: Asks) { super(`${status}`); this.status = status; this.said = said; this.asks = asks; }
}
type Asks = { error: "key"; question: string; keys: string[]; /** it is to pick a PIN, and how it is with the one they have */ pin?: "none" | "on" | "off" } | { error: "pin"; pin: "type" | "pick" };
type Shown = Awaited<ReturnType<typeof showPasskey>>;
/** Something waits until they show their passkey. Null: they would rather not. */
export type KeyNeed = Extract<Asks, { error: "key" }> & { done(shown: Shown | null): void };
/** Or until they type their PIN, or pick one. `left` and `why` say what was wrong with the last one. */
export type PinNeed = Extract<Asks, { error: "pin" }> & { left?: number; why?: string; done(said: string | null): void };
export type Need = KeyNeed | PinNeed;
/** What they press instead of their PIN. */
export const FORGOT = "forgot";
export type Body = { do: string; [more: string]: unknown };

/* What this page was opened with. It is behind the #, so it is in nobody's list of addresses:
   an invitation, money that is waiting for somebody, and the word that says this is them. */
const behind = (name: string) => { const v = new URLSearchParams(window.location.hash.slice(1)).get(name); return v && /^[\w-]{1,80}$/.test(v) ? v : null; };
/* Logging in goes by another site and back, and all of these have to be there still: the envelope they came for,
   who invited them, and what our bot said about them. */
const CLAIM = "pennywise claim", FROM = "pennywise from", TICKET = "pennywise ticket";
const kept = (name: string, at: string) => { try { return behind(name) ?? sessionStorage.getItem(at); } catch { return behind(name); } };
const keep = (name: string, at: string) => { const v = behind(name); if (v) try { sessionStorage.setItem(at, v); } catch { /* they open the link again */ } };
const drop = (at: string) => { try { sessionStorage.removeItem(at); } catch { /* it was not there */ } };
export const claimCode = () => kept("c", CLAIM), invitation = () => kept("from", FROM), ticket = () => kept("in", TICKET);
export const keepAll = () => { keep("c", CLAIM); keep("from", FROM); keep("in", TICKET); };
/* Who they came to pay. It waits while they make a card and put money in, until they paid or said not now. */
const ASK = "pennywise ask";
export const askCode = () => kept("a", ASK);
export const keepAsk = () => keep("a", ASK);
/** They said they would, so the box opens for it as soon as they can. */
export const payAsk = {
  set: () => { try { sessionStorage.setItem(`${ASK} now`, "1"); } catch { /* it is on the page for them to press */ } },
  is: () => { try { return !!sessionStorage.getItem(`${ASK} now`); } catch { return false; } },
  done: () => drop(`${ASK} now`),
};
export const forgetAsk = () => { drop(ASK); payAsk.done(); if (behind("a")) window.history.replaceState(null, "", window.location.pathname); };
/** Right after their card they pick a PIN. Kept for the tab, because that may end on another page. */
const PIN = "pennywise pin";
export const pinNext = {
  set: () => { try { sessionStorage.setItem(PIN, "1"); } catch { /* then it is asked for when they pay */ } },
  is: () => { try { return !!sessionStorage.getItem(PIN); } catch { return false; } },
  done: () => drop(PIN),
};
const HEADERS = [["X-Invitation", invitation], ["X-Claim", claimCode], ["X-Ask", askCode], ["X-Ticket", ticket]] as const;
/** It has done its work, so it should not be there when somebody else looks at the address. */
export const forget = () => { window.history.replaceState(null, "", window.location.pathname); [CLAIM, FROM, TICKET].forEach(drop); };
async function ask(body?: Body, watch = false): Promise<Answer | Stranger> {
  const about = new URLSearchParams();
  if (watch) about.set("watch", "");
  const res = await fetch(`/api/account?${about}`, {
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...Object.fromEntries(HEADERS.flatMap(([header, get]) => { const v = get(); return v ? [[header, v]] : []; })) },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    // a face, or an address of their own, can take a while. Anything else is quick or lost.
    signal: AbortSignal.timeout(body?.do.startsWith("face") || ["add", "swap", "limit", "add key", "earn", "unsave"].includes(body?.do ?? "") ? 180_000 : 30_000),
  });
  if (res.status === 428) throw new Failed(428, undefined, await res.json());
  if (!res.ok) throw new Failed(res.status, res.status === 422 ? (await res.json()).error : undefined);
  return res.json();
}

/** Why Penny's own account on X was not connected. Only whoever runs this sees these. */
const NOT: Record<string, string> = { penny: "X didn't let Penny in. Try once more.", person: "That's a person's account. Sign in on X as Penny first.", key: "That took too long. Try once more." };

/** The account, live. The server holds the truth; this shows it and passes on what you do. */
export function usePennywise() {
  const [view, setView] = useState<View | null>(null);
  /** nobody is signed in here, and what the page may say to them */
  const [guest, setGuest] = useState<Guest | null>(null);
  /** they are waiting for money to come in */
  const [watching, setWatching] = useState(false);
  /** somebody is looking at the code, waiting for the other phone */
  const [linking, setLinking] = useState(false);
  const [face, setFace] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);
  const [need, setNeed] = useState<Need | null>(null);
  /** the app they came back from without having signed in there */
  const not = useRef<string | null | undefined>(undefined);

  const show = useCallback((next: Answer | Stranger) => {
    if ("guest" in next) { setGuest(next.guest); return setView(null); }
    setGuest(null);
    setView(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await ask(undefined, watching);
      if (!busy.current) show(next);
      if (not.current === undefined) { not.current = behind("not"); if (not.current) window.history.replaceState(null, "", window.location.pathname); }
      setProblem(not.current ? NOT[not.current] ?? `${appOf(not.current)?.label ?? "It"} didn't tell us who you are. Try once more.` : null);
      not.current = null;
    } catch (e) { setProblem("No connection."); }
  }, [show, watching]);

  useEffect(() => {
    // what came in while they were away is looked for behind the first answer, so they ask twice
    let again = 0;
    const look = () => { void refresh(); clearTimeout(again); again = window.setTimeout(() => void refresh(), 2_200); };
    look();
    const back = () => document.visibilityState === "visible" && look();
    // another invitation opened in this tab changes nothing but what is behind the #
    const another = () => void (window.location.hash.includes("=") && window.location.reload());
    document.addEventListener("visibilitychange", back);
    window.addEventListener("hashchange", another);
    return () => { clearTimeout(again); document.removeEventListener("visibilitychange", back); window.removeEventListener("hashchange", another); };
  }, [refresh]);

  // while money is moving, the page could not reach us, another phone is on this account, or there was no seat for them, look again soon
  const every = problem ? 3_000 : view?.moving ? 700 : linking || watching || view?.linked || view?.me.ready === false || (view?.me.practised && !view.balance && !view.lines.some((l) => l.kind === "money")) ? 2_000 : view ? 8_000 : guest?.soon ? 1_500 : guest?.closed ? 15_000 : 0;
  useEffect(() => {
    if (!every) return;
    const t = window.setInterval(() => document.visibilityState === "visible" && void refresh(), every);
    return () => clearInterval(t);
  }, [every, refresh]);

  /** Asks, and gets what it takes first: their PIN, or their passkey. Null: they would rather not. */
  const through = useCallback(async (body: Body): Promise<Answer | Stranger | null> => {
    const wants = <T,>(need: (done: (v: T | null) => void) => Need) => new Promise<T | null>((done) => setNeed(need(done)));
    /** What they typed is passed on once, and kept nowhere. */
    const type = async (): Promise<boolean> => {
      for (let left: number | undefined; ;) {
        const said = await wants<string>((done) => ({ error: "pin", pin: "type", left, done }));
        if (!said) return false;
        if (said === FORGOT) return !!(await go({ do: "new pin" }));
        left = ((await ask({ do: "pin", pin: said })) as Answer).left;
        // none left: it is off, and what they wanted says what now
        if (!left) return true;
      }
    };
    const pick = async (): Promise<boolean> => {
      for (let why: string | undefined; ;) {
        const said = await wants<string>((done) => ({ error: "pin", pin: "pick", why, done }));
        if (!said) return false;
        try { return !!(await go({ do: "new pin", pin: said })); }
        catch (e) { why = e instanceof Failed ? e.said : undefined; if (!why) throw e; }
      }
    };
    const go = async (it: Body): Promise<Answer | Stranger | null> => {
      for (;;) {
        try { return await ask(it); }
        catch (e) {
          const asks = e instanceof Failed ? e.asks : undefined;
          if (!asks) throw e;
          if (asks.error === "key") {
            const shown = await wants<Shown>((done) => ({ ...asks, done }));
            setNeed(null);
            if (!shown) return null;
            await ask({ do: "unlock", ...shown });
          } else {
            const ok = await (asks.pin === "type" ? type() : pick());
            setNeed(null);
            if (!ok) return null;
            // picking one was all they wanted
            if (it.do === "new pin") return ask();
          }
        }
      }
    };
    try { return await go(body); } finally { setNeed(null); }
  }, []);

  /** `onNo` is told what we say instead of a notice, where there is a better place for it. */
  const act = useCallback(async (body: Body, onNo?: (why: string) => void): Promise<Answer | null> => {
    if (busy.current) return null;
    busy.current = true;
    try {
      const next = await through(body);
      // their PIN may be off since
      if (!next) { window.setTimeout(() => void refresh()); return null; }
      show(next);
      setProblem(null);
      return next as Answer;
    } catch (e) {
      const status = e instanceof Failed ? e.status : 0, said = e instanceof Failed ? e.said : undefined;
      if (said && onNo) onNo(said);
      else setProblem(said ?? (status === 429 ? "One at a time. Give it a moment." : status === 410 ? "Log in again." : "No connection."));
      if (status === 410) show({ guest: { invited: false, open: false, apps: [], doors: [], proved: [], waiting: [] } });
      return null;
    } finally {
      busy.current = false;
    }
  }, [show, through, refresh]);

  const link = useCallback(async () => (await act({ do: "link" }))?.code ?? null, [act]);
  const unlink = useCallback(() => act({ do: "unlink" }), [act]);
  const tap = useCallback((does: "yes" | "no", id: string) => act({ do: does, id }), [act]);
  /** Reads it back: nothing moves until that is approved. */
  const pay = useCallback((to: Handle | { person: string }, cents: number, note: string | undefined, onNo: (why: string) => void, more: { ask?: string; every?: Every } = {}) => act({ do: "pay", to, cents, ...(note ? { note } : {}), ...more }, onNo), [act]);
  const callBack = useCallback((id: string) => act({ do: "call back", id }), [act]);
  const setLook = useCallback((look: Look) => act({ do: "look", look }), [act]);
  /** What a payment was for. The sound goes on its own, because it is so much bigger than the words. */
  const say = useCallback(async (line: MoneyLine, said: Omit<Said, "voice">, sound?: Blob) => {
    const kept = await act({ do: "say", line: line.id, ...said });
    if (!kept || !sound) return kept;
    try {
      const r = await fetch(`/api/voice?line=${line.id}`, { method: "POST", headers: { "Content-Type": sound.type.split(";")[0] }, body: sound, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error();
      await refresh();
    } catch { setProblem("The sound didn't save. Your words did."); }
    return kept;
  }, [act, refresh]);
  /** Something only their passkey can do. The server says what it has to answer, when it takes that at all. Null: it did not happen. */
  const sign = useCallback(async (body: Body, onNo?: (why: string) => void): Promise<Answer | null> => {
    const no = onNo ?? setProblem, asked = await act(body, onNo);
    if (!asked?.prove) return asked;
    if (!canUseFace()) { no("This browser has no Face ID or passkeys. Open this on your phone."); return null; }
    let answer: Shown["answer"];
    try { answer = (await showPasskey(asked.prove, asked.credentialId!)).answer; }
    catch { no("That didn't finish. Nothing changed."); return null; }
    return act({ ...body, answer }, onNo);
  }, [act]);
  const setLimit = useCallback((cents: number) => sign({ do: "limit", cents }), [sign]);

  /** One more passkey, on the device in front of them, and what one they have has to answer to let it in. */
  const makeKey = useCallback(async () => {
    if (!view) return null;
    let key: Awaited<ReturnType<typeof makePasskey>>;
    try { key = await makePasskey(view.me.name, view.me.keys.map((k) => k.id)); }
    catch (e) { setProblem((e as Error).name === "InvalidStateError" ? "This device has your key already." : "That didn't finish. Try once more."); return null; }
    const asked = await act({ do: "add key", ...key });
    return asked?.prove ? { key, prove: asked.prove, by: asked.credentialId!, old: false } : null;
  }, [act, view]);
  /** It is on their account after this. */
  const letIn = useCallback(async (made: NonNullable<Awaited<ReturnType<typeof makeKey>>>) => {
    // an answer counts once, so after one that did not do it there is a new question
    if (made.old) {
      const asked = await act({ do: "add key", ...made.key });
      if (!asked?.prove) return false;
      Object.assign(made, { prove: asked.prove, by: asked.credentialId!, old: false });
    }
    let answer: Shown["answer"];
    try { answer = (await showPasskey(made.prove, made.by)).answer; }
    catch { setProblem("That didn't finish. Try once more."); return false; }
    made.old = true;
    return !!(await act({ do: "add key", ...made.key, answer }));
  }, [act]);

  const useFace = useCallback(async (id: string): Promise<Answer | null> => {
    if (!canUseFace()) { setProblem("This browser has no Face ID or passkeys. Try a smaller amount."); return null; }
    setFace(true);
    try {
      const asked = (await act({ do: "face ask", id }))?.face;
      if (asked) return await act({ do: "face send", id, answers: await signWithFace(asked.credentialId, asked.challenges) });
    } catch { setProblem("Face ID didn't finish. Nothing was sent."); }
    finally { setFace(false); }
    return null;
  }, [act]);

  return { view, guest, act, refresh, pay, callBack, setLook, say, setProblem, setWatching, face, problem, tap, useFace, sign, setLimit, makeKey, letIn, need, link, unlink, setLinking };
}
export type Pennywise = ReturnType<typeof usePennywise>;
