"use client";

import Link from "next/link";
import { useState } from "react";
import { Coin } from "@/components/coin/Coin";
import { inked } from "@/components/sky/Ink";
import type { Asked, Asking, AskLink, Held, MoneyLine, Repeat, SavedLine } from "@/lib/app/types";
import { forgetAsk } from "@/lib/app/usePennywise";
import { dayOf, left, when } from "@/lib/app/when";
import { shown } from "@/lib/handles";
import { lookOf } from "@/lib/looks";
import { eur, usd } from "@/lib/money";
import { AppMark } from "./AppMark";
import { payLink } from "./AskSheet";
import { ShareClaim } from "./ShareClaim";
import { useMine } from "./Provider";
import { PlaySaid } from "./SayIt";
import { useCopy } from "./Sheets";
import { Thing } from "./tags";
import { LinkIcon, UndoIcon } from "./icons";

export const STATE: Partial<Record<MoneyLine["status"], string>> = { going: "On its way", unsure: "Still on its way", failed: "Didn't go through", held: "Waiting for them", back: "Came back to you" };
export const nameOn = (l: MoneyLine) => (l.outside ? "Money in" : l.to ? shown(l.to) : l.name);

/** Joined up, with one capital. */
export const sentence = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(", ").replace(/, (For |Just now$|Yesterday$)/g, (m) => m.toLowerCase()).replace(/^\p{Ll}/u, (c) => c.toUpperCase());

export const muchOf = (l: MoneyLine) => ((l.dir === "in" || l.coin) && l.eurCents != null ? eur(l.eurCents) : usd(l.cents));
export const isDead = (l: MoneyLine) => l.status === "failed" || l.status === "back";
/** Whoever is on the other side, or the app they were found in. */
export function Face({ line, size }: { line: MoneyLine; size: number }) {
  const friend = useMine().me.people.find((p) => p.id === line.person);
  return line.outside ? <img src="/things/coin.webp" alt="" width={size} height={size} /> : line.to && !friend ? <AppMark app={line.to.app} size={size} /> : <Coin look={friend?.look ?? lookOf(line.name)} size={size} />;
}

/** One payment. The rest of it is one press away. */
export function MoneyRow({ line, slim, hide }: { line: MoneyLine; slim?: boolean; /** nobody is to read how much over their shoulder */ hide?: boolean }) {
  const { me, see } = useMine(), friend = me.people.find((p) => p.id === line.person), out = line.dir === "out", dead = isDead(line);
  return (
    <li>
      <button type="button" onClick={() => see(line.id)} className="row winks" data-slim={slim}>
        <span className="relative grid h-11 w-11 shrink-0 place-items-center">
          <Face line={line} size={40} />
          {line.said && <Thing tag={line.said.tag} size={22} className="absolute -bottom-1 -right-1.5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] font-bold leading-snug tracking-[-0.01em]">{friend?.name ?? nameOn(line)}</span>
          <span className="block truncate text-[14px] leading-snug text-ink/60">{sentence(STATE[line.status], line.said?.words || (line.note ? `For ${line.note}` : ""), when(line.at))}</span>
        </span>
        <span className={`amount ${slim ? "text-[20px]" : "text-[23px]"} ${dead ? "text-ink/40 line-through" : out ? "" : "text-jade-600"}`}>{hide ? "••••" : `${out ? "" : "+"}${muchOf(line)}`}</span>
      </button>
      {!slim && line.said?.voice && <PlaySaid line={line} className="mb-3 ml-[70px]" />}
    </li>
  );
}

/** Into savings, or back. */
export const SavedRow = ({ line, slim, hide }: { line: SavedLine; slim?: boolean; hide?: boolean }) => (
  <li>
    <Link href="/app/savings" className="row" data-slim={slim}>
      <span className="grid h-11 w-11 shrink-0 place-items-center"><img src={inked("jar")} alt="" width={32} height={40} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-bold leading-snug tracking-[-0.01em]">{line.cents < 0 ? "From savings" : "Saved"}</span>
        <span className="block truncate text-[14px] leading-snug text-ink/60">{sentence(line.goal ? `${line.cents < 0 ? "From" : "For"} ${line.goal}` : "", line.itself ? "by itself" : "", when(line.at))}</span>
      </span>
      <span className={`amount ${slim ? "text-[20px]" : "text-[23px]"}`}>{hide ? "••••" : `${line.cents < 0 ? "+" : ""}${usd(Math.abs(line.cents))}`}</span>
    </Link>
  </li>
);

/** Set aside for somebody who has not come for it yet. */
export function HeldRow({ held }: { held: Held }) {
  const { callBack } = useMine();
  const [busy, setBusy] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-3">
      <span className="relative shrink-0"><img src="/things/envelope.webp" alt="" width={52} height={52} /><AppMark app={held.to.app} size={24} className="absolute -bottom-1 -right-1" /></span>
      <span className="min-w-0 flex-1 basis-[180px]">
        <span className="block truncate text-[18px] font-bold tracking-[-0.01em]"><span className="tabular-nums">{usd(held.cents)}</span> for {shown(held.to)}</span>
        <span className="block truncate text-[15px] text-ink/60">{[held.told ? "They know" : "They don't know yet", held.note, left(held.until)].filter(Boolean).join(", ")}</span>
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <ShareClaim held={held} small />
        <button type="button" disabled={busy} onClick={async () => { setBusy(true); await callBack(held.id); setBusy(false); }} className="btn" data-size="s" data-kind="soft"><UndoIcon className="h-4 w-4" />Call back</button>
      </span>
    </li>
  );
}

/** A friend asks them for money. */
export function AskedRow({ ask }: { ask: Asked }) {
  const { me, payNext, act } = useMine(), friend = me.people.find((p) => p.id === ask.person);
  if (!friend) return null;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-3">
      <Coin look={ask.look} size={52} />
      <span className="min-w-0 flex-1 basis-[180px]">
        <span className="block truncate text-[18px] font-bold tracking-[-0.01em]">{ask.name} asks for <span className="tabular-nums">{usd(ask.cents)}</span></span>
        <span className="block truncate text-[15px] text-ink/60">{sentence(ask.note ? `For ${ask.note}` : "", when(ask.at))}</span>
      </span>
      <span className="flex items-center gap-2 max-sm:w-full max-sm:pl-[68px]">
        <button type="button" onClick={() => payNext({ who: { person: friend }, cents: ask.cents, note: ask.note, ask: ask.id })} className="btn" data-size="s">Pay {usd(ask.cents)}</button>
        <button type="button" onClick={() => void act({ do: "ask off", id: ask.id })} className="btn" data-size="s" data-kind="soft">Not now</button>
      </span>
    </li>
  );
}
/** What they asked for themselves. */
export function AskingRow({ ask }: { ask: Asking }) {
  const { act } = useMine(), { done, copy } = useCopy(), [sure, setSure] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-3">
      {ask.look ? <Coin look={ask.look} size={46} /> : <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-mist"><LinkIcon /></span>}
      <span className="min-w-0 flex-1 basis-[180px]">
        <span className="block truncate text-[18px] font-bold tracking-[-0.01em]"><span className="tabular-nums">{usd(ask.cents)}</span> from {ask.name ?? "anyone with the link"}</span>
        <span className="block truncate text-[15px] text-ink/60">{sentence(ask.note ? `For ${ask.note}` : "", ask.person ? undefined : ask.paid ? `${ask.paid} paid` : "nobody paid yet", left(ask.until))}</span>
      </span>
      <span className={`flex items-center gap-2 ${ask.person ? "" : "max-sm:w-full max-sm:pl-[62px]"}`}>
        {!ask.person && <button type="button" onClick={() => copy(payLink(ask.id))} className="btn" data-size="s" data-kind="soft">{done ? "Copied" : "Copy link"}</button>}
        <button type="button" onBlur={() => setSure(false)} onClick={() => (sure ? void act({ do: "ask off", id: ask.id }) : setSure(true))} data-sure={sure} className="quiet px-1">{sure ? "Sure?" : "Take back"}</button>
      </span>
    </li>
  );
}
/** They came by a link that asks for money. It waits until it is paid or put away. */
export function useLink() {
  const { view, me, payNext, act } = useMine(), asked = view.asked && !view.asked.spent && !view.asked.mine ? view.asked : null;
  const friend = asked ? me.people.find((p) => p.id === asked.person) : undefined;
  const pay = async () => {
    if (!asked) return;
    const met = friend ? null : await act({ do: "meet" }), id = met?.asked && !met.asked.spent ? met.asked.person : undefined, them = friend ?? met?.me.people.find((p) => p.id === id);
    if (them) payNext({ who: { person: them }, cents: asked.cents, note: asked.note, ...(asked.cents ? { ask: asked.id } : {}) });
  };
  return { asked, friend, link: asked && !asked.paid ? asked : null, pay };
}
/** It is theirs to pay, or to put away. */
export function LinkRow({ link, onPay }: { link: Extract<AskLink, { id: string }>; onPay(): Promise<void> }) {
  const { refresh } = useMine();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-3">
      <Coin look={link.look} size={52} />
      <span className="min-w-0 flex-1 basis-[180px]">
        <span className="block truncate text-[18px] font-bold tracking-[-0.01em]">{link.cents ? <>{link.from} asks for <span className="tabular-nums">{usd(link.cents)}</span></> : `Pay ${link.from}`}</span>
        <span className="block truncate text-[15px] text-ink/60">{link.note ? `For ${link.note}` : "You opened their link"}</span>
      </span>
      <span className="flex items-center gap-2 max-sm:w-full max-sm:pl-[68px]">
        <button type="button" onClick={() => void onPay()} className="btn" data-size="s">{link.cents ? `Pay ${usd(link.cents)}` : "Pay"}</button>
        <button type="button" onClick={() => { forgetAsk(); void refresh(); }} className="btn" data-size="s" data-kind="soft">Not now</button>
      </span>
    </li>
  );
}
/** A payment that goes again by itself. */
export function RepeatRow({ repeat: r }: { repeat: Repeat }) {
  const { act } = useMine(), [sure, setSure] = useState(false);
  return (
    <li className="flex min-h-[76px] items-center gap-4 px-3 py-3">
      <Coin look={r.look} size={46} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[18px] font-bold tracking-[-0.01em]"><span className="tabular-nums">{usd(r.cents)}</span> to {r.name}</span>
        <span className="block text-[15px] leading-snug text-ink/60">{r.why ? `It didn't go. ${r.why}` : `Every ${r.every}, next on ${dayOf(r.next)}`}</span>
      </span>
      <button type="button" onBlur={() => setSure(false)} onClick={() => (sure ? void act({ do: "stop repeating", id: r.id }) : setSure(true))} data-sure={sure} className="quiet shrink-0">{sure ? "Sure?" : "Stop"}</button>
    </li>
  );
}
