"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { carriedCard } from "@/lib/app/carried";
import { canUseFace, makePasskey, showPasskey } from "@/lib/app/face";
import { faceWord } from "@/lib/app/face-word";
import type { Guest } from "@/lib/app/types";
import { forget, invitation, keepAll, pinNext } from "@/lib/app/usePennywise";
import { nameTrouble, tidyName } from "@/lib/brain/names";
import { APPS, appOf, handleOf, isMasked, shown, type AppId, type Handle } from "@/lib/handles";
import { longDayOf } from "@/lib/app/when";
import { lookOf, type Look } from "@/lib/looks";
import { are, both } from "@/lib/money";
import { AppMark } from "./AppMark";
import { CardEditor } from "./Card";
import { useHere } from "./Provider";
import { FingerprintIcon } from "./icons";

export const useAble = () => { const [able, setAble] = useState(true); useEffect(() => setAble(canUseFace()), []); return able; };
export const useFaceWord = () => { const [w, setW] = useState("Face ID"); useEffect(() => setW(faceWord()), []); return w; };

/** For somebody who has an account: any passkey of theirs opens it too, without logging in. */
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

/** Everybody logs in first, with an account they have already. If that opens one here, they are in. Somebody new makes a card then. */
export function ComeIn({ onIn, onNot, calm, title, leave, at }: { onIn(): void; /** they picked the wrong way in. Without it that is shown here */ onNot?(): void; calm?: boolean; /** what it says over the ways to log in */ title?: string; /** before they go off to log in */ leave?(): void; at?: Back }) {
  const { guest } = useHere(), [again, setAgain] = useState(false), login = guest?.login;
  if (!login || again) return <LogIn title={title} leave={leave} at={at} />;
  return (
    <div className="grid justify-items-center gap-1">
      <MakeCard onIn={onIn} calm={calm} />
      <NotYou login={login} onNot={onNot ?? (() => setAgain(true))} />
    </div>
  );
}
/** Whoever has an account already may have picked the wrong way in. */
export const NotYou = ({ login, onNot }: { login: Handle; onNot(): void }) => (
  <p className="not-you flex flex-wrap items-center justify-center gap-x-2 px-4 text-center text-[15px] leading-snug">
    <span className="opacity-80">Logged in as {shown(login)}.</span>
    <button type="button" onClick={onNot} className="press min-h-[44px] font-bold underline underline-offset-4">Log in another way</button>
  </p>
);

/** Nobody new fits just now. Whoever is here already gets in as ever. */
export const isFull = (g?: Guest | null) => !!g?.closed && !g.soon && !g.here;
/** They logged in, and there is no seat for them. The page asks again by itself, so it opens when there is one. */
export function Full({ onNot, leave, at }: { onNot?(): void; leave?(): void; at?: Back }) {
  const { guest } = useHere(), [again, setAgain] = useState(false), { waiting, login } = guest!, cents = waiting.reduce((n, w) => n + w.cents, 0), until = Math.min(...waiting.map((w) => w.until ?? Infinity));
  if (again || !login) return <LogIn leave={leave} at={at} />;
  return (
    <div className="card enter grid justify-items-center gap-3 px-6 pb-4 pt-9 text-center text-ink">
      <p className="max-w-[16ch] text-balance font-display text-[34px] font-semibold leading-[1.04] tracking-[-0.02em]">{cents ? `Your ${both(cents)} ${are(cents)} waiting` : "Every seat is taken for now"}</p>
      <p className="max-w-[32ch] text-pretty text-[17px] leading-snug text-ink/60">{cents ? `Every seat is taken for now. ${until < Infinity ? `They're kept for you until ${longDayOf(until)}. ` : ""}` : "More are coming. "}Leave this page open and it lets you in when there&apos;s one.</p>
      <NotYou login={login} onNot={onNot ?? (() => setAgain(true))} />
    </div>
  );
}

/** Where they come back to. Nothing: the envelope they were looking at. */
type Back = "app" | "you";
/** The ways in, on a card of their own. */
export function LogIn({ title, leave, at }: { title?: string; leave?(): void; at?: Back }) {
  const { guest } = useHere(), { busy, signIn } = useSignIn(), able = useAble(), word = useFaceWord();
  // said before they log in, and not after. Some still get in, so the ways to stay
  const full = isFull(guest), taken = "Every seat is taken for now", says = title ?? (full ? taken : "Log in or sign up");
  return (
    <section aria-label={says} className="card enter grid w-full max-w-[440px] gap-5 px-6 pb-4 pt-8 text-center text-ink sm:px-8">
      <h2 className="text-balance font-display text-[32px] font-semibold leading-[1.05] tracking-[-0.02em]">{says}</h2>
      {full && <p className="-mt-2 text-pretty text-[17px] leading-snug text-ink/60">{title ? `${taken}. ` : ""}Got an account, or money waiting for you? Come in.</p>}
      <Prove apps={guest?.doors ?? []} at={at} door leave={leave} />
      {able && <button type="button" disabled={busy} onClick={() => { leave?.(); void signIn(); }} className="quiet -mt-1 justify-center"><FingerprintIcon className="h-5 w-5" />{busy ? "Waiting" : `Been here before? Use ${word}`}</button>}
    </section>
  );
}

/** Their card, and the passkey that makes the money theirs. */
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
      pinNext.set();
      if (await act({ do: "come in", from: invitation() ?? undefined, name: tidy, look: mine, ...key, slip: first.slip, answer }, setWhy)) { forget(); onIn(); }
      else pinNext.done();
    } catch { setProblem("That didn't finish. Try once more."); }
    finally { setBusy(false); }
  };
  return (
    <CardEditor look={mine} onLook={setLook} name={name} onName={(n) => { setName(n); setWhy(null); }} autoFocus={!calm}>
      <p role="alert" className={`text-[15px] font-medium leading-snug text-[#B3372B] ${why ? "enter pt-4" : ""}`}>{why}</p>
      {able ? (
        <>
          <button type="button" disabled={busy || !name.trim()} onClick={go} className="btn mt-5 w-full"><FingerprintIcon className="h-6 w-6" />{busy ? "Waiting" : made ? "Once more, to open it" : `Lock it with ${word}`}</button>
          <p className="mt-3 text-[14px] leading-snug text-ink/60">It&apos;s the key to your money, and we never see it. You log in the way you just did, on any device.</p>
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

/** Shows that a username is theirs, at the app that knows. `only` when it has to be that one, `now` when they picked the app already, `door` when it is to log in. */
export function Prove({ apps, only, now, at, door, leave, onDone }: { apps: AppId[]; only?: Handle; now?: AppId; at?: Back; door?: boolean; leave?(): void; onDone?(): void }) {
  const { act, view, guest } = useHere(), ways = view?.email ?? guest?.email;
  // the page only shows the first letter of somebody's address, so they type it themselves
  const known = only?.app === "email" && !isMasked(only) ? only.name : "";
  const [mail, setMail] = useState(known), [step, setStep] = useState<"pick" | "mail" | "code" | "away">((only?.app ?? now) === "email" ? "mail" : "pick");
  const [code, setCode] = useState(""), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false), [went, setWent] = useState<string | null>(null);

  const go = async (app: AppId, name?: string) => {
    setBusy(true); setWhy(null);
    const a = await act({ do: "prove", app, ...(name ? { name } : {}), ...(at ? { at } : {}) }, setWhy);
    setBusy(false);
    if (a?.sent) return setStep("code");
    if (!a?.go) return;
    leave?.();
    // our bot answers with a button of its own, so this page can stay. The others come back here by themselves.
    if (a.go.startsWith("https://t.me/")) { setWent(a.go); setStep("away"); window.open(a.go, "_blank", "noopener"); }
    else { keepAll(); window.location.assign(a.go); }
  };
  const off = useRef(false);
  useEffect(() => {
    if (!now || now === "email" || off.current) return;
    off.current = true;
    void go(now);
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
    if (await act({ do: "code", code: six }, (w) => { setWhy(w); setCode(""); })) onDone?.();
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
          {ways?.google && !door && <Google busy={busy} onClick={() => void go("email")} />}
          {ways?.google && ways.code && !door && <p className="py-0.5 text-center text-[15px] opacity-80">or a code in your mail</p>}
          {ways?.code && <><input autoFocus={now === "email" && (door || !ways.google)} className="field text-ink" type="email" inputMode="email" autoComplete="email" readOnly={!!known} aria-label="Your email address" placeholder="you@example.com" value={mail} onChange={(e) => { setMail(e.target.value); setWhy(null); }} />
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
      {door && <button type="button" onClick={() => { setStep("pick"); setCode(""); setWhy(null); }} className="quiet -mt-2 justify-center">Another way</button>}
    </form>
  );
  if (now && (busy || !why)) return <span className="typing text-ink/40"><i /><i /><i /></span>;
  if (door) return (
    <div className="grid gap-2.5">
      {apps.includes("email") && ways?.google && <Google busy={busy} onClick={() => void go("email")} />}
      {APPS.filter((a) => apps.includes(a.id) && a.id !== "email").map((a) => <button key={a.id} type="button" disabled={busy} onClick={() => void go(a.id)} className="btn" data-kind="soft"><AppMark app={a.id} size={24} />Continue with {a.label}</button>)}
      {apps.includes("email") && ways?.code && <button type="button" disabled={busy} onClick={() => setStep("mail")} className="btn" data-kind="soft"><AppMark app="email" size={24} />Continue with email</button>}
      {!apps.length && <p className="text-[16px] opacity-70">Just waking up. Give it a moment.</p>}
      {why && <p role="alert" className="text-[15px] font-medium">{why}</p>}
    </div>
  );
  const all = only ? [appOf(only.app)!] : APPS.filter((a) => apps.includes(a.id));
  return (
    <div className="grid justify-items-center gap-2.5">
      <div className="flex flex-wrap justify-center gap-2.5">
        {all.map((a) => <button key={a.id} type="button" disabled={busy || !apps.includes(a.id)} onClick={() => (a.id === "email" ? setStep("mail") : void go(a.id))} className="btn" data-kind={only ? undefined : "soft"}><AppMark app={a.id} size={26} className="-ml-1" />{only ? `Log in as ${shown(only)}` : a.label}</button>)}
      </div>
      <p role="alert" className="text-[15px] font-medium">{why}</p>
    </div>
  );
}
const Google = ({ busy, onClick }: { busy: boolean; onClick(): void }) => <button type="button" disabled={busy} onClick={onClick} className="btn" data-kind="soft"><img src="/apps/google.svg" alt="" width={22} height={22} />Continue with Google</button>;
