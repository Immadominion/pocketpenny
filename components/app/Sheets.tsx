"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { centsOf } from "@/lib/app/draft";
import type { Code, Invited, MoneyLine } from "@/lib/app/types";
import { invitation, forget } from "@/lib/app/usePennywise";
import { nameTrouble, tidyName } from "@/lib/brain/names";
import { eur, eurExact, usd, usdExact } from "@/lib/money";
import { REAL } from "@/lib/mode";
import { SITE_NAME } from "@/lib/site";
import { AppMark } from "./AppMark";
import { AskSheet, LinkSheet } from "./AskSheet";
import { JarSheet, RepeatsSheet } from "./JarSheet";
import { KeySheet } from "./Key";
import { PinSheet } from "./Pin";
import { useMine } from "./Provider";
import { Sheet } from "./Sheet";

export const Words = ({ children }: { children: ReactNode }) => <p className="mt-2 text-[17px] leading-relaxed text-ink/60">{children}</p>;
export const Why = ({ children }: { children: string | null }) => <p role="alert" className="min-h-[36px] pt-2.5 text-[15px] font-medium leading-snug text-[#B3372B]">{children}</p>;

/** Puts something on the clipboard, and says so for a moment. */
export function useCopy() {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = window.setTimeout(() => setDone(false), 2_000); return () => clearTimeout(t); }, [done]);
  return { done, copy: (text: string) => void navigator.clipboard.writeText(text).then(() => setDone(true), () => {}) };
}
export function Either<T extends string>({ label, all, value, onPick }: { label: string; all: readonly (readonly [T, string])[]; value: T; onPick(v: T): void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-full bg-mist p-1">
      {all.map(([v, name]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onPick(v)} className="press h-11 rounded-full px-5 text-[16px] font-bold text-ink/60 aria-pressed:bg-white aria-pressed:text-night aria-pressed:shadow-[0_1px_4px_rgb(10_10_10/0.14)]">{name}</button>
      ))}
    </div>
  );
}
export const COINS = [["USD", "Dollars"], ["EUR", "Euros"]] as const;

/** Where money comes in. The one place that has to say which money, because any other kind is lost there. */
function AddSheet() {
  const { sheet, open: show, view, act, setWatching } = useMine();
  const open = sheet === "add", onClose = () => show(null);
  const [at, setAt] = useState<string | null>(null), [why, setWhy] = useState<string | null>(null), [since, setSince] = useState(0);
  const { done, copy } = useCopy();
  useEffect(() => {
    setWatching(open);
    if (!open) return;
    setWhy(null);
    setSince(view.lines.at(-1)?.id ?? 0);
    let gone = false;
    void act({ do: "add" }, undefined, setWhy).then((a) => { if (!gone && a?.add) setAt(a.add.address); });
    return () => { gone = true; };
    // only when it opens: what is on the screen then is what is old
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const came = view.lines.findLast((l): l is MoneyLine => l.kind === "money" && !!l.outside && l.id > since);
  return (
    <Sheet open={open} onClose={onClose} art="coin" title={came ? `${came.eurCents != null ? eur(came.eurCents) : usd(came.cents)} is in` : "Add money"}>
      <Words>{REAL ? "Send USDC on Stellar to this address. Any other coin or network is lost. Try a dollar first."
        : "This is practice, so never send money of your own here. Get free test dollars at faucet.circle.com: choose USDC and Stellar Testnet, and paste this address."}</Words>
      <p className="mt-5 min-h-[88px] select-all rounded-[20px] bg-mist px-5 py-4 font-mono text-[15px] font-medium leading-relaxed [word-break:break-all]">{at ?? <span className="typing text-ink/40"><i /><i /><i /></span>}</p>
      <p aria-live="polite" className="min-h-[52px] py-3.5 text-[15px] font-medium leading-snug text-ink/60">{why ?? (at && !came ? "It takes about a minute to show up here." : "")}</p>
      <button type="button" className="btn w-full" disabled={!at} onClick={() => (came ? onClose() : copy(at!))}>{came ? "Done" : done ? "Copied" : "Copy address"}</button>
    </Sheet>
  );
}

/** Their own money, to an address of their own. It is read back in the box, and only a passkey sends it. */
function OutSheet() {
  const { sheet, open: show, view, me, act } = useMine();
  const open = sheet === "out", balance = view.balance, euros = me.euros;
  const [coin, setCoin] = useState<"USD" | "EUR">("USD"), [much, setMuch] = useState(""), [to, setTo] = useState(""), [why, setWhy] = useState<string | null>(null);
  useEffect(() => { if (open) { setMuch(""); setTo(""); setWhy(null); setCoin(!balance && euros ? "EUR" : "USD"); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const have = coin === "EUR" ? euros : balance, cents = centsOf(much.replace("€", ""));
  const go = async () => { if (await act({ do: "take out", cents, coin, to: to.trim() }, undefined, setWhy)) show(null); };
  return (
    <Sheet open={open} onClose={() => show(null)} art="money" title="Take money out">
      <Words>To a Stellar wallet of your own. Not straight to an exchange: it can get lost there.</Words>
      {euros > 0 && balance > 0 && <div className="mt-4"><Either label="Which money" all={COINS} value={coin} onPick={(c) => { setCoin(c); setMuch(""); }} /></div>}
      <form onSubmit={(e) => { e.preventDefault(); void go(); }} className="mt-5 grid gap-2.5">
        <div className="relative">
          <input className="field pr-[150px]" aria-label="How much" inputMode="decimal" placeholder={coin === "EUR" ? "€0" : "$0"} value={much} maxLength={10} onChange={(e) => { setMuch(e.target.value); setWhy(null); }} />
          <button type="button" disabled={!have} onClick={() => setMuch((have / 100).toFixed(2))} className="press absolute bottom-[5px] right-[5px] h-11 rounded-[14px] bg-white px-3.5 text-[15px] font-bold tabular-nums disabled:opacity-40">All {coin === "EUR" ? eurExact(have) : usdExact(have)}</button>
        </div>
        <input className="field font-mono !text-[15px]" aria-label="Address" placeholder="G… address" value={to} maxLength={80} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => { setTo(e.target.value); setWhy(null); }} />
        <Why>{why}</Why>
        <button type="submit" className="btn w-full" disabled={!cents || !to.trim()}>Read it back</button>
      </form>
    </Sheet>
  );
}

/** A link for one friend, by the name you will call them. */
function InviteSheet() {
  const { sheet, open: show, me, act } = useMine();
  const open = sheet === "invite";
  const [name, setName] = useState(""), [made, setMade] = useState<Invited | null>(null), [why, setWhy] = useState<string | null>(null);
  const { done, copy } = useCopy();
  useEffect(() => { if (open) { setName(""); setMade(null); setWhy(null); } }, [open]);
  const link = made ? `${window.location.origin}/app#from=${made.code}` : "";
  const make = async () => {
    const trouble = nameTrouble(tidyName(name), me.people.map((p) => p.name));
    if (trouble) return setWhy(trouble);
    setWhy(null);
    setMade((await act({ do: "invite", name }, undefined, setWhy))?.invite ?? null);
  };
  const share = () => { if (!navigator.share) return copy(link); void navigator.share({ url: link }).catch(() => {}); };
  return (
    <Sheet open={open} onClose={() => show(null)} art="envelope" title={made ? `Send this to ${made.name}` : "Bring a friend in"}>
      <Words>{made ? "To nobody else. Whoever opens it first is who you pay. It works once, for a week." : "No money, just a link. They get their own card, and you can pay each other."}</Words>
      {made ? (
        <>
          <p className="mb-5 mt-5 select-all rounded-[20px] bg-mist px-5 py-4 text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{link}</p>
          <button type="button" className="btn w-full" onClick={share}>{done ? "Copied" : "Share"}</button>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void make(); }} className="mt-5">
          <input className="field" aria-label="What you call them" placeholder="What you call them" value={name} maxLength={20} autoCapitalize="words" autoComplete="off" onChange={(e) => { setName(e.target.value); setWhy(null); }} />
          <Why>{why}</Why>
          <button type="submit" className="btn w-full" disabled={!name.trim()}>Make a link</button>
        </form>
      )}
    </Sheet>
  );
}

/** Somebody who is in already opened an invitation. */
function AcceptSheet() {
  const { view, act } = useMine();
  // never filled in for them: a name they type themselves cannot be made to look like somebody else's
  const [name, setName] = useState(""), [why, setWhy] = useState<string | null>(null), [away, setAway] = useState(false);
  const from = away ? undefined : view.invitation?.from, close = () => { setAway(true); forget(); };
  const yes = async () => { if (await act({ do: "accept", from: invitation(), name }, undefined, setWhy)) close(); };
  return (
    <Sheet open={!!from} onClose={close} title={`${from ?? ""} wants to pay you`}>
      <Words>That&apos;s what they call themselves. Only add them if you know them.</Words>
      <form onSubmit={(e) => { e.preventDefault(); void yes(); }} className="mt-5">
        <input className="field" aria-label="What you call them" placeholder="What you call them" value={name} maxLength={20} autoCapitalize="words" autoComplete="off" onChange={(e) => { setName(e.target.value); setWhy(null); }} />
        <Why>{why}</Why>
        <button type="submit" className="btn w-full" disabled={!name.trim()}>Add them</button>
      </form>
    </Sheet>
  );
}

/** Where we can be texted: a bot's name on Telegram, or a number on iMessage. */
type There = { app: "telegram" | "imessage"; to: string };
/** +12025550100, the way people write it, and never cut in two at the end of a line. */
const written = (number: string) => number.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "+1\u00a0($1)\u00a0$2-$3");
/** Opens that chat, with the code already in it. */
const chatWith = ({ app, to }: There, code?: string) =>
  app === "imessage" ? `sms:${to}${code ? `?&body=${code}` : ""}` : `https://t.me/${to}${code ? `?start=${code.replace("-", "")}` : ""}`;

/** Puts a chat app on this same account, for whoever texts the code from there. */
function ChatSheet() {
  const { sheet, open: show, view, link, unlink, setLinking } = useMine();
  const open = sheet === "telegram" || sheet === "imessage", last = useRef<There["app"]>("telegram");
  // it stays the one it was while it goes away
  if (open) last.current = sheet;
  const app = last.current, to = view[app], there: There | null = to ? { app, to } : null, linked = view.linkedIn === app ? view.linked : undefined;
  const [code, setCode] = useState<Code | null>(null), [left, setLeft] = useState(0);
  useEffect(() => setLinking(open), [open, setLinking]);
  // a code as soon as it opens
  useEffect(() => {
    if (!open || linked || code) return;
    let gone = false;
    const get = async () => { const made = await link(); if (made && !gone) setCode(made); };
    void get();
    const t = window.setInterval(get, 3_000);
    return () => { gone = true; clearInterval(t); };
  }, [open, linked, code, link]);
  // used, run out, or put away: that code is over
  useEffect(() => { if (!open || linked) setCode(null); }, [open, linked]);
  useEffect(() => {
    if (!code) return;
    const tick = () => { const s = Math.ceil((code.until - Date.now()) / 1_000); setLeft(Math.max(0, s)); if (s <= 0) setCode(null); };
    tick();
    const t = window.setInterval(tick, 1_000);
    return () => clearInterval(t);
  }, [code]);
  if (!there) return null;
  const label = there.app === "imessage" ? "iMessage" : "Telegram";
  return (
    <Sheet open={open} onClose={() => show(null)} title={`${SITE_NAME} on ${label}`}>
      <Words>{linked ? `${app === "imessage" ? "iMessage" : `${linked}'s chat`} has this same money.` : `Text this to ${there.app === "imessage" ? written(there.to) : `@${there.to}`}, nobody else. ${view.linkedIn ? "It moves here from your other chat." : "Same money in both."}`}</Words>
      <div className="grid h-[132px] place-content-center text-center" aria-live="polite">
        {linked ? <span className="mx-auto"><AppMark app={there.app} size={72} /></span> : code ? (
          <>
            <p className="select-all font-mono text-[38px] font-semibold leading-none tabular-nums">{code.code}</p>
            <p className="mt-3 text-[15px] font-medium tabular-nums text-ink/60">Works once. {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</p>
          </>
        ) : <span className="typing text-ink/40"><i /><i /><i /></span>}
      </div>
      {linked ? <button type="button" onClick={() => void unlink()} className="btn w-full" data-kind="soft">Unlink</button>
        : <a href={chatWith(there, code?.code)} {...(there.app === "telegram" ? { target: "_blank", rel: "noreferrer" } : {})} className="btn w-full"><AppMark app={there.app} size={24} />Open {there.app === "imessage" ? "Messages" : label}</a>}
    </Sheet>
  );
}

export const Sheets = () => <><AddSheet /><OutSheet /><InviteSheet /><AcceptSheet /><ChatSheet /><AskSheet /><LinkSheet /><JarSheet /><RepeatsSheet /><KeySheet /><PinSheet /></>;
