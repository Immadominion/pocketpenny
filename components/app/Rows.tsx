"use client";

import { useState } from "react";
import { Coin } from "@/components/coin/Coin";
import type { Held, MoneyLine } from "@/lib/app/types";
import { left, when } from "@/lib/app/when";
import { shown } from "@/lib/handles";
import { lookOf } from "@/lib/looks";
import { eur, usd } from "@/lib/money";
import { AppMark } from "./AppMark";
import { ShareClaim } from "./PayBox";
import { useMine } from "./Provider";
import { PlaySaid, SayIt } from "./SayIt";
import { Thing } from "./tags";
import { ArrowRightIcon, UndoIcon } from "./icons";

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
            {friend && <button type="button" className="quiet" onClick={() => payNext({ person: friend })}>{out ? "Pay again" : `Pay ${friend.name}`}<ArrowRightIcon className="h-4 w-4" /></button>}
            {line.receipt && <a href={line.receipt} target="_blank" rel="noreferrer" className="quiet">Receipt</a>}
            {out && !line.coin && line.eurCents != null && !dead && <span className="text-[15px] text-ink/60">They got {eur(line.eurCents)}</span>}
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
