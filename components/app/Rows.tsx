"use client";

import { useState } from "react";
import { Coin } from "@/components/coin/Coin";
import type { Asked, Asking, AskLink, Friend, Held, MoneyLine } from "@/lib/app/types";
import { forgetAsk } from "@/lib/app/usePennywise";
import { left, when } from "@/lib/app/when";
import { shown } from "@/lib/handles";
import { lookOf } from "@/lib/looks";
import { eur, pennies, usd } from "@/lib/money";
import { AppMark } from "./AppMark";
import { payLink } from "./AskSheet";
import { ShareClaim } from "./PayBox";
import { useMine } from "./Provider";
import { PlaySaid, SayIt } from "./SayIt";
import { useCopy } from "./Sheets";
import { Thing } from "./tags";
import { ArrowRightIcon, LinkIcon, UndoIcon } from "./icons";

const STATE: Partial<Record<MoneyLine["status"], string>> = { going: "On its way", unsure: "Still on its way", failed: "Didn't go through", held: "Waiting for them", back: "Came back to you" };
export const nameOn = (l: MoneyLine) => (l.outside ? "Money in" : l.to ? shown(l.to) : l.name);

/** Joined up, with one capital. */
const sentence = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(", ").replace(/, (For |Just now$|Yesterday$)/g, (m) => m.toLowerCase()).replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/** One payment. Opens to say what it was for. */
export function MoneyRow({ line }: { line: MoneyLine }) {
  const { me, payNext } = useMine();
  const [open, setOpen] = useState(false);
  const friend = me.people.find((p) => p.id === line.person), out = line.dir === "out", dead = line.status === "failed" || line.status === "back";
  const what = line.said?.words || (line.note ? `For ${line.note}` : ""), much = (!out || line.coin) && line.eurCents != null ? eur(line.eurCents) : usd(line.cents);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="row winks">
        <span className="relative grid h-12 w-12 shrink-0 place-items-center">
          {line.outside ? <img src="/things/coin.webp" alt="" width={44} height={44} /> : line.to && !friend ? <AppMark app={line.to.app} size={42} /> : <Coin look={friend?.look ?? lookOf(line.name)} size={42} />}
          {line.said && <Thing tag={line.said.tag} size={24} className="absolute -bottom-1 -right-1.5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[18px] font-bold tracking-[-0.01em]">{friend?.name ?? nameOn(line)}</span>
          <span className="block truncate text-[15px] text-ink/60">{sentence(STATE[line.status], what, when(line.at))}</span>
        </span>
        <span className={`amount text-[24px] ${dead ? "text-ink/40 line-through" : out ? "" : "text-jade-600"}`}>{out ? "" : "+"}{much}</span>
      </button>
      {open && (
        <div className="enter grid gap-3 pb-5 pl-3 pr-3 sm:pl-[74px]">
          {!dead && <SayIt line={line} />}
          <div className="flex flex-wrap items-center gap-x-5">
            {friend && <button type="button" className="quiet" onClick={() => payNext({ who: { person: friend } })}>{out ? "Pay again" : `Pay ${friend.name}`}<ArrowRightIcon className="h-4 w-4" /></button>}
            {line.receipt && <a href={line.receipt} target="_blank" rel="noreferrer" className="quiet">Receipt</a>}
            {out && !line.coin && line.eurCents != null && !dead && <span className="text-[15px] text-ink/60">They got {eur(line.eurCents)}</span>}
            {line.saved && <span className="text-[15px] text-ink/60">{pennies(line.saved)} went in your jar</span>}
          </div>
        </div>
      )}
      {!open && line.said?.voice && <PlaySaid line={line} className="mb-3 ml-[74px]" />}
    </li>
  );
}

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
/** They opened a link that asks for money. It is theirs to pay, or to put away. */
export function LinkRow({ link, friend }: { link: Extract<AskLink, { id: string }>; friend?: Friend }) {
  const { payNext, act, refresh } = useMine();
  const pay = async () => {
    const met = friend ? null : await act({ do: "meet" }), id = met?.asked && !met.asked.spent ? met.asked.person : undefined, them = friend ?? met?.me.people.find((p) => p.id === id);
    if (them) payNext({ who: { person: them }, cents: link.cents, note: link.note, ...(link.cents ? { ask: link.id } : {}) });
  };
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-3">
      <Coin look={link.look} size={52} />
      <span className="min-w-0 flex-1 basis-[180px]">
        <span className="block truncate text-[18px] font-bold tracking-[-0.01em]">{link.cents ? <>{link.from} asks for <span className="tabular-nums">{usd(link.cents)}</span></> : `Pay ${link.from}`}</span>
        <span className="block truncate text-[15px] text-ink/60">{link.note ? `For ${link.note}` : "You opened their link"}</span>
      </span>
      <span className="flex items-center gap-2 max-sm:w-full max-sm:pl-[68px]">
        <button type="button" onClick={() => void pay()} className="btn" data-size="s">{link.cents ? `Pay ${usd(link.cents)}` : "Pay"}</button>
        <button type="button" onClick={() => { forgetAsk(); void refresh(); }} className="btn" data-size="s" data-kind="soft">Not now</button>
      </span>
    </li>
  );
}
