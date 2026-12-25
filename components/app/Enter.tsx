"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { carriedCard } from "@/lib/app/carried";
import { canUseFace, makePasskey, showPasskey } from "@/lib/app/face";
import { faceWord } from "@/lib/app/face-word";
import { forget, invitation, keepClaim } from "@/lib/app/usePennywise";
import { nameTrouble, tidyName } from "@/lib/brain/names";
import { APPS, appOf, handleOf, isMasked, shown, type AppId, type Handle } from "@/lib/handles";
import { lookOf, type Look } from "@/lib/looks";
import { AppMark } from "./AppMark";
import { CardEditor } from "./Card";
import { useHere } from "./Provider";
import { FingerprintIcon } from "./icons";

const useAble = () => { const [able, setAble] = useState(true); useEffect(() => setAble(canUseFace()), []); return able; };
export const useFaceWord = () => { const [w, setW] = useState("Face ID"); useEffect(() => setW(faceWord()), []); return w; };

/** For somebody who has an account: any passkey of theirs opens it. */
export function useSignIn() {
  const { act, setProblem } = useHere();
  const [busy, setBusy] = useState(false);
  const signIn = async () => {
    if (!canUseFace()) return setProblem("This browser can't hold your key. Open this page in Safari or Chrome.");
    setBusy(true);
    try {
      const question = (await act({ do: "question" }))?.question;
      if (question) await act({ do: "sign in", ...(await showPasskey(question)) });
    } catch { setProblem("That didn't finish. Try once more."); }
    finally { setBusy(false); }
  };
  return { busy, signIn };
}

/** Their card, and the passkey that makes the account theirs. */
export function MakeCard({ onIn, calm }: { onIn(): void; /** there is something else to look at first */ calm?: boolean }) {
  const { act, setProblem } = useHere();
  const able = useAble(), word = useFaceWord();
  const [name, setName] = useState(""), [look, setLook] = useState<Look | null>(null), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ credentialId: string; publicKey: string } | null>(null);
  // the one they made on the front page
  useEffect(() => { const c = carriedCard(); if (c) { setName(c.name); setLook(c.look); } }, []);
  // until they pick, it follows the name, and it is the sky outside
  const mine = look ?? { ...(name.trim() ? lookOf(tidyName(name)) : ({ face: "smile", metal: "gold" } as const)), sky: "clock" as const };

  const go = async () => {
    const tidy = tidyName(name), trouble = name.trim() ? nameTrouble(tidy) : "What do friends call you?";
    if (trouble) return setWhy(trouble);
    setWhy(null); setBusy(true);
    try {
      const key = made ?? (await makePasskey(tidy));
      if (!made) { setMade(key); return; }
      const first = await act({ do: "question", ...key });
      if (!first?.question) return;
      const { answer } = await showPasskey(first.question, key.credentialId);
      if (await act({ do: "come in", from: invitation() ?? undefined, name: tidy, look: mine, ...key, slip: first.slip, answer }, undefined, setWhy)) { forget(); onIn(); }
    } catch { setProblem("That didn't finish. Try once more."); }
    finally { setBusy(false); }
  };
  return (
    <CardEditor look={mine} onLook={setLook} name={name} onName={(n) => { setName(n); setWhy(null); }} autoFocus={!calm}>
      <p role="alert" className={`text-[15px] font-medium leading-snug text-[#B3372B] ${why ? "enter pt-4" : ""}`}>{why}</p>
      {able ? (
        <>
          <button type="button" disabled={busy || !name.trim()} onClick={go} className="btn mt-5 w-full"><FingerprintIcon className="h-6 w-6" />{busy ? "Waiting" : made ? "Once more, to open it" : `Lock it with ${word}`}</button>
          <p className="mt-3 text-[14px] leading-snug text-ink/60">That makes the only key to your account. If you lose it, nobody can get in, not even us.</p>
        </>
      ) : <NoKeys />}
    </CardEditor>
  );
}
function NoKeys() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-5">
      <button type="button" className="btn w-full" onClick={() => void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true))}>{copied ? "Copied" : "Copy the link"}</button>
      <p className="mt-3 text-[14px] leading-snug text-ink/60">This browser can&apos;t hold your key. Open the link in Safari or Chrome.</p>
    </div>
  );
}

/** Shows that a username is theirs, at the app that knows. `only` when it has to be that one, `at` when they picked the app already. */
export function Prove({ apps, only, at, onDone }: { apps: AppId[]; only?: Handle; at?: AppId; onDone?(): void }) {
  const { act, view, guest } = useHere(), ways = view?.email ?? guest?.email;
  // the page only shows the first letter of somebody's address, so they type it themselves
  const known = only?.app === "email" && !isMasked(only) ? only.name : "";
  const [mail, setMail] = useState(known), [step, setStep] = useState<"pick" | "mail" | "code" | "away">((only?.app ?? at) === "email" ? "mail" : "pick");
  const [code, setCode] = useState(""), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false), [went, setWent] = useState<string | null>(null);

  const go = async (app: AppId, name?: string) => {
    setBusy(true); setWhy(null);
    const a = await act({ do: "prove", app, ...(name ? { name } : {}), ...(at ? { you: true } : {}) }, undefined, setWhy);
    setBusy(false);
    if (a?.sent) return setStep("code");
    if (!a?.go) return;
    // Telegram answers with a button of its own, so this page can stay. The others come back here by themselves.
    if (app === "telegram") { setWent(a.go); setStep("away"); window.open(a.go, "_blank", "noopener"); }
    else { keepClaim(); window.location.assign(a.go); }
  };
  const off = useRef(false);
  useEffect(() => {
    if (!at || at === "email" || off.current) return;
    off.current = true;
    void go(at);
    // once, for the press that brought them here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const send = (e: FormEvent) => {
    e.preventDefault();
    const h = handleOf("email", mail);
    if (!h) return setWhy("That isn't an email address.");
    void go("email", h.name);
  };
  const check = async (six: string) => {
    setBusy(true); setWhy(null);
    if (await act({ do: "code", code: six }, undefined, (w) => { setWhy(w); setCode(""); })) onDone?.();
    setBusy(false);
  };
  if (step === "away") return (
    <div className="enter grid justify-items-center gap-3 text-center">
      <p className="max-w-[30ch] text-[17px] leading-snug">Press Start in Telegram. It gives you a button that brings you back.</p>
      <a href={went!} target="_blank" rel="noreferrer" className="btn" data-kind="soft"><AppMark app="telegram" size={24} />Open it again</a>
    </div>
  );
  if (step === "mail" || step === "code") return (
    <form onSubmit={send} className="enter mx-auto grid w-full max-w-[380px] gap-2.5">
      {step === "mail" ? (
        <>
          {ways?.google && <button type="button" disabled={busy} onClick={() => void go("email")} className="btn" data-kind="soft"><img src="/apps/google.svg" alt="" width={22} height={22} />Continue with Google</button>}
          {ways?.google && ways.code && <p className="py-0.5 text-center text-[15px] opacity-80">or a code in your mail</p>}
          {ways?.code && <><input className="field text-ink" type="email" inputMode="email" autoComplete="email" readOnly={!!known} aria-label="Your email address" placeholder="you@example.com" value={mail} onChange={(e) => { setMail(e.target.value); setWhy(null); }} />
          <button type="submit" disabled={busy || !mail} className="btn"><AppMark app="email" size={24} />{busy ? "Sending" : "Send me a code"}</button></>}
          {ways && !ways.google && !ways.code && <p className="text-center text-[16px]">Email isn&apos;t on yet.</p>}
        </>
      ) : (
        <>
          <label className="text-center text-[16px]" htmlFor="six">The six numbers we sent to {mail}</label>
          <input id="six" autoFocus className="field !h-[68px] text-center font-mono !text-[32px] tracking-[0.3em] text-ink" inputMode="numeric" autoComplete="one-time-code" maxLength={6} disabled={busy} value={code} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setCode(v); setWhy(null); if (v.length === 6) void check(v); }} />
          <button type="button" onClick={() => { setStep("mail"); setCode(""); }} className="press h-11 text-[15px] font-bold opacity-70">Send it again</button>
        </>
      )}
      <p role="alert" className="min-h-[22px] text-center text-[15px] font-medium">{why}</p>
    </form>
  );
  if (at && (busy || !why)) return <span className="typing text-ink/40"><i /><i /><i /></span>;
  const all = only ? [appOf(only.app)!] : APPS.filter((a) => apps.includes(a.id));
  return (
    <div className="grid justify-items-center gap-2.5">
      <div className="flex flex-wrap justify-center gap-2.5">
        {all.map((a) => <button key={a.id} type="button" disabled={busy || !apps.includes(a.id)} onClick={() => (a.id === "email" ? setStep("mail") : void go(a.id))} className="btn" data-kind={only ? undefined : "soft"}><AppMark app={a.id} size={26} className="-ml-1" />{only ? `Sign in as ${shown(only)}` : a.label}</button>)}
      </div>
      <p role="alert" className="text-[15px] font-medium">{why}</p>
    </div>
  );
}
