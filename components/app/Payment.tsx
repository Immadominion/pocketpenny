"use client";

import { useRef, useState } from "react";
import type { MoneyLine } from "@/lib/app/types";
import { left } from "@/lib/app/when";
import { eur, pennies, usdExact } from "@/lib/money";
import { useMine } from "./Provider";
import { Face, STATE, isDead, muchOf, nameOn } from "./Rows";
import { SayIt } from "./SayIt";
import { ShareClaim } from "./ShareClaim";
import { Sheet } from "./Sheet";
import { UndoIcon } from "./icons";

const whole = (at?: number) => (at ? new Date(at).toLocaleString([], { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) : "");

/** All there is to say about one payment, and what can still be done about it. */
export function PaymentSheet() {
  const { sheet, open: show, view, me, seen, payNext, askNext, callBack } = useMine();
  const [busy, setBusy] = useState(false);
  const now = view.lines.find((l): l is MoneyLine => l.kind === "money" && l.id === seen), last = useRef(now);
  if (now) last.current = now;
  // while it goes away, what was on it stays
  const line = now ?? last.current, open = sheet === "payment" && !!now;
  if (!line) return null;
  const friend = me.people.find((p) => p.id === line.person), out = line.dir === "out", dead = isDead(line), name = friend?.name ?? nameOn(line);
  const held = line.status === "held" ? view.held.find((h) => line.to && h.to.app === line.to.app && h.to.name === line.to.name && h.cents === line.cents && Math.abs(h.at - (line.at ?? h.at)) < 5_000) ?? view.held.find((h) => line.to && h.to.app === line.to.app && h.to.name === line.to.name && h.cents === line.cents) : undefined;
  const facts = [
    [out ? "Sent" : "Came in", whole(line.at)],
    ["In dollars", line.coin || line.eurCents != null && !out ? "" : usdExact(line.cents)],
    ["For", line.note ?? ""],
    ["They got", out && !line.coin && line.eurCents != null && !dead ? eur(line.eurCents) : ""],
    ["Into savings", line.saved ? pennies(line.saved) : ""],
    ["Goes back to you", held ? `If nobody claims it. ${left(held.until)}` : ""],
  ].filter(([, v]) => v);
  return (
    <Sheet open={open} onClose={() => show(null)} title={`${out ? "To" : "From"} ${name}`} bare>
      <div className="grid justify-items-center pt-2 text-center">
        <Face line={line} size={76} />
        <p className={`amount mt-5 text-[56px] ${dead ? "text-ink/40 line-through" : out ? "" : "text-jade-600"}`}>{out ? "" : "+"}{muchOf(line)}</p>
        <p className="mt-2 max-w-full truncate text-[20px] font-bold tracking-[-0.01em]">{line.outside ? "Money in" : `${out ? "to" : "from"} ${name}`}</p>
        {STATE[line.status] && <p className={`mt-1 text-[16px] font-medium ${line.status === "failed" ? "text-[#B3372B]" : "text-ink/60"}`}>{STATE[line.status]}</p>}
      </div>
      <dl className="mt-5 border-t border-ink/10 pt-2">
        {facts.map(([k, v]) => <div key={k} className="flex min-h-[44px] items-center justify-between gap-6 text-[16px]"><dt className="shrink-0 text-ink/60">{k}</dt><dd className="min-w-0 break-words text-right font-bold tabular-nums">{v}</dd></div>)}
      </dl>
      {!dead && <div className="mt-3"><SayIt key={line.id} line={line} /></div>}
      {held && <div className="mt-4 grid justify-items-center gap-1"><ShareClaim held={held} small /><button type="button" disabled={busy} onClick={async () => { setBusy(true); await callBack(held.id); setBusy(false); }} className="quiet"><UndoIcon className="h-4 w-4" />Call it back</button></div>}
      <div className="mt-5 flex flex-wrap gap-2">
        {friend && <button type="button" className="btn flex-1" onClick={() => payNext({ who: { person: friend } })}>{out ? "Pay again" : "Pay back"}</button>}
        {friend && out && !dead && <button type="button" className="btn flex-1" data-kind="soft" onClick={() => askNext({ people: [friend], cents: line.cents, note: line.note })}>Ask for it</button>}
        {!friend && line.to && !held && <button type="button" className="btn flex-1" onClick={() => payNext({ who: { handle: line.to! } })}>Pay again</button>}
        {line.receipt && <a href={line.receipt} target="_blank" rel="noreferrer" className="btn flex-1" data-kind="soft">Receipt</a>}
      </div>
    </Sheet>
  );
}
