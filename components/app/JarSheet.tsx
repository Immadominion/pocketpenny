"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Coin } from "@/components/coin/Coin";
import { centsOf } from "@/lib/app/draft";
import { dayOf } from "@/lib/app/when";
import { usd, usdExact, type Cents } from "@/lib/money";
import { Amount, useCount } from "./Money";
import { useMine } from "./Provider";
import { Sheet } from "./Sheet";
import { Why, Words } from "./Sheets";
import { Switch } from "./Switch";

/** How many coins say this much: one for the first pennies, and full at about a hundred dollars. */
const coinsFor = (cents: Cents) => (cents <= 0 ? 0 : Math.min(26, Math.ceil(Math.sqrt(cents) / 3.9)));
/** Rows of coins, each lying in the gaps of the one under it. */
const spot = (i: number) => {
  const perTwo = 9, two = Math.floor(i / perTwo), at = i % perTwo, low = at < 5, row = two * 2 + (low ? 0 : 1), x = low ? at : at - 5 + 0.5;
  // no two lie quite the same way
  return { left: `${7 + x * 17.4 + ((i * 7) % 5) * 0.5}%`, bottom: `${3 + row * 12.4 + ((i * 3) % 4) * 0.5}%`, "--turn": `${((i * 53) % 50) - 25}deg`, "--fall": `${(i % 5) * 0.045}s` } as CSSProperties;
};
export function Glass({ cents, className = "" }: { cents: Cents; className?: string }) {
  const n = coinsFor(cents);
  return (
    <span aria-hidden className={`jar ${className}`}>
      <span className="jar-glass">{Array.from({ length: n }, (_, i) => <img key={i} src="/things/coin.webp" alt="" className="jar-coin" style={spot(i)} draggable={false} />)}</span>
      <span className="jar-lid" />
    </span>
  );
}

/** Money they put by. It stays in their account and out of what they can spend. */
export function JarSheet() {
  const { sheet, open: show, view, act } = useMine();
  const open = sheet === "jar", { cents: inside, roundUp } = view.jar, shown = useCount(inside);
  const [much, setMuch] = useState(""), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setMuch(""); setWhy(null); } }, [open]);
  const cents = centsOf(much);
  const move = async (n: Cents) => { setBusy(true); setWhy(null); if (await act({ do: "jar", cents: n }, undefined, setWhy)) setMuch(""); setBusy(false); };
  return (
    <Sheet open={open} onClose={() => show(null)} title="Penny jar">
      <Words>Put some by, so you don&apos;t spend it. Take it out any time.</Words>
      <div className="mt-5 flex items-end justify-center gap-6">
        <Glass cents={inside} className="w-[150px]" />
        <p className="pb-6"><span className="sr-only">In the jar: </span><Amount cents={shown} always className="text-[52px]" /></p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (cents) void move(cents); }} className="mt-6">
        <input className="field" aria-label="How much" inputMode="decimal" autoComplete="off" placeholder={`You have ${usdExact(view.balance)}`} value={much} maxLength={8} onChange={(e) => { setMuch(e.target.value); setWhy(null); }} />
        <Why>{why}</Why>
        <div className="flex gap-2">
          <button type="submit" disabled={busy || !cents} className="btn flex-1">Put in</button>
          <button type="button" disabled={busy || !inside} onClick={() => void move(-(cents || inside))} className="btn flex-1" data-kind="soft">{cents || !inside ? "Take out" : "Take all out"}</button>
        </div>
      </form>
      <div className="mt-5 border-t border-ink/10 pt-4">
        <Switch on={roundUp} onTurn={(on) => void act({ do: "round up", on })} label="Keep the change" words="Send $4.60, and 40 pennies go in the jar." />
      </div>
    </Sheet>
  );
}

/** Payments that go again by themselves. */
export function RepeatsSheet() {
  const { sheet, open: show, view, act, payNext } = useMine();
  const open = sheet === "repeats", all = view.repeats, [sure, setSure] = useState<string | null>(null);
  const month = useMemo(() => all.reduce((n, r) => n + (r.every === "week" ? Math.round((r.cents * 52) / 12) : r.cents), 0), [all]);
  return (
    <Sheet open={open} onClose={() => show(null)} art="calendar" title="On repeat">
      <Words>{all.length ? `About ${usd(month)} a month. They go by themselves until you stop them.` : "Rent, pocket money, your share of the wifi. Send it once, and it goes again every week or every month."}</Words>
      {all.length > 0 ? (
        <ul className="mt-4 grid gap-1">
          {all.map((r) => (
            <li key={r.id} className="flex min-h-[72px] items-center gap-3">
              <Coin look={r.look} size={46} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[18px] font-bold tracking-[-0.01em]"><span className="tabular-nums">{usd(r.cents)}</span> to {r.name}</span>
                <span className="block text-[15px] leading-snug text-ink/60">{r.why ? `It didn't go. ${r.why}` : `Every ${r.every}, next on ${dayOf(r.next)}`}</span>
              </span>
              <button type="button" onBlur={() => setSure(null)} onClick={() => { if (sure !== r.id) return setSure(r.id); setSure(null); void act({ do: "stop repeating", id: r.id }); }} data-sure={sure === r.id} className="quiet shrink-0">{sure === r.id ? "Sure?" : "Stop"}</button>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" onClick={() => { show(null); payNext(view.me.people[0] ? { who: { person: view.me.people[0] }, every: "month" } : "new"); }} className="btn mt-6 w-full">Pay somebody</button>
      )}
    </Sheet>
  );
}
