"use client";

import { useEffect, useRef, useState } from "react";
import type { Savings as Saved } from "@/lib/app/types";
import { dayOf } from "@/lib/app/when";
import { faceWord } from "@/lib/app/face-word";
import { usd } from "@/lib/money";
import { Glass } from "./Glass";
import { Amount, useCount } from "./Money";
import { PageName } from "./PageName";
import { useHere, useMine } from "./Provider";
import { rateOf } from "./rate";
import { Into, Pic, looseIn } from "./SaveSheets";
import { Switch } from "./Switch";
import { ArrowDownIcon, PlusIcon } from "./icons";

const YEAR = 365.25 * 86_400_000;
/** What it has made, growing while they look at it. */
function Made({ s }: { s: Saved }) {
  const at = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const from = Date.now(), quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = () => {
      const made = Math.max(0, s.made + s.exact * ((s.rate ?? 0) / 10_000) * ((Date.now() - from) / YEAR));
      if (at.current) at.current.textContent = `$${made.toFixed(made >= 10 ? 6 : 9)}`;
    };
    draw();
    const t = window.setInterval(draw, quiet ? 5_000 : 90);
    return () => clearInterval(t);
  }, [s.made, s.exact, s.rate]);
  return <span ref={at} className="font-bold tabular-nums text-jade-600" />;
}

export default function Savings() { return useHere().view ? <All /> : null; }
/** Everything they saved: what it makes, what it is for, and what goes in by itself. */
function All() {
  const { view, open, saveNext, openGoal, act, sign } = useMine(), s = view.savings, shown = useCount(s.cents), rate = rateOf(s.rate), loose = looseIn(s);
  const [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const start = async () => { setWhy(null); setBusy(true); await sign({ do: "earn" }, setWhy); setBusy(false); };
  const idle = Math.min(s.waiting, s.room);
  return (
    <main className="mx-auto grid w-full max-w-[1180px] items-start gap-4 px-3 pb-24 pt-6 sm:px-5 sm:pt-10 lg:grid-cols-[1.3fr_1fr]">
      <PageName className="col-span-full px-3 pb-2 sm:px-1">Savings</PageName>
      <div className="grid gap-4">
        <section aria-label="What you have saved" className="card p-6 sm:p-8">
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[17px] font-bold text-ink/60">Saved</p>
              <p className="mt-2"><Amount cents={shown} always className="text-[clamp(56px,8vw,92px)]" /></p>
              <p className="mt-3 min-h-[24px] text-[16px] leading-snug text-ink/60">{s.earning > 0 ? <>Made <Made s={s} /> so far</> : rate ? "Nothing earns yet" : "Out of the way of what you spend"}</p>
            </div>
            <Glass cents={s.cents} className="w-[84px] shrink-0 sm:w-[132px]" />
          </div>
          <div className="mt-6 flex gap-2">
            <button type="button" onClick={() => saveNext({ way: "in" })} className="btn flex-1"><PlusIcon />Put in</button>
            <button type="button" disabled={!s.cents || !!s.moving} onClick={() => saveNext({ way: "out", goal: loose ? undefined : s.goals.find((g) => g.cents)?.id })} className="btn flex-1" data-kind="soft"><ArrowDownIcon />Take out</button>
          </div>
        </section>
        <section aria-label="What it earns" className="card flex flex-wrap items-center gap-x-5 gap-y-3 px-6 py-5 sm:px-8">
          {s.moving ? <><span className="typing text-ink/50" aria-hidden><i /><i /><i /></span><p className="flex-1 text-[17px] font-bold">{s.moving === "in" ? "Starting to earn" : "Coming back to you"}</p></>
            : <>
              <p className="min-w-0 flex-1 basis-[200px]"><span className="block text-[20px] font-bold tracking-[-0.01em]">{rate ? <><span className="text-jade-600">{rate}</span> a year right now</> : "Nothing to earn right now"}</span>
                <span className="block text-pretty text-[15px] leading-snug text-ink/60">{idle > 0 && rate ? `${usd(idle)} waits and earns nothing yet.` : s.earning > 0 ? `${usd(s.earning)} earns. It isn't insured.` : "Lent out, so it isn't insured."}</span></p>
              {idle > 0 && rate && <button type="button" disabled={busy} onClick={() => void start()} className="btn shrink-0" data-size="s">{busy ? "Waiting" : `Start with ${faceWord()}`}</button>}
              <button type="button" onClick={() => open("earns")} className="quiet shrink-0">How it earns</button>
            </>}
          {why && <p role="alert" className="enter w-full text-[15px] font-medium text-[#B3372B]">{why}</p>}
        </section>
      </div>
      <div className="grid gap-4">
        <section aria-label="Goals" className="card px-3 pb-3 pt-5">
          <h2 className="px-3 font-display text-[24px] font-semibold tracking-[-0.02em]">Goals</h2>
          <ul className="mt-2">
            {s.goals.map((g) => {
              const far = g.target ? Math.min(1, g.cents / g.target) : 0;
              return (
                <li key={g.id} className="flex items-center gap-1">
                  <button type="button" onClick={() => openGoal(g.id)} className="row min-w-0 flex-1">
                    <Pic thing={g.thing} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-bold leading-snug tracking-[-0.01em]">{g.name}</span>
                      {g.target ? <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-mist"><span className="block h-full origin-left rounded-full bg-jade-600 transition-transform duration-300 ease-out" style={{ transform: `scaleX(${far})` }} /></span> : <span className="block text-[14px] text-ink/60">No rush</span>}
                    </span>
                    <span className="text-right"><span className="amount block text-[20px]">{usd(g.cents)}</span>{g.target && <span className="block text-[13px] font-medium tabular-nums text-ink/60">of {usd(g.target)}</span>}</span>
                  </button>
                  <button type="button" aria-label={`Put some in ${g.name}`} onClick={() => saveNext({ way: "in", goal: g.id })} className="press mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-mist"><PlusIcon className="h-4 w-4" /></button>
                </li>
              );
            })}
            {s.goals.length < 8 && <li><button type="button" onClick={() => openGoal(null)} className="row"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-mist text-ink/70"><PlusIcon className="h-5 w-5" /></span><span><span className="block text-[17px] font-bold">{s.goals.length ? "Another one" : "Save for something"}</span>{!s.goals.length && <span className="block text-[14px] text-ink/60">A trip, a laptop, the rent</span>}</span></button></li>}
          </ul>
        </section>
        <section aria-label="Automatic" className="card grid gap-5 p-6">
          <h2 className="font-display text-[24px] font-semibold tracking-[-0.02em]">Automatic</h2>
          <div className="grid gap-2.5">
            <Switch on={s.roundUp.on} onTurn={(on) => void act({ do: "round up", on, goal: s.roundUp.goal })} label="Round up" words="Send $4.60, and 40 pennies go in." />
            {s.roundUp.on && <Into goals={s.goals} value={s.roundUp.goal} onPick={(goal) => void act({ do: "round up", on: true, goal })} />}
          </div>
          <button type="button" onClick={() => open("regular")} className="press flex w-full items-center gap-4 text-left">
            <span className="min-w-0 flex-1"><span className="block text-[18px] font-bold">{s.every ? `${usd(s.every.cents)} every ${s.every.every}` : "Every week or month"}</span>
              <span className={`block text-pretty text-[16px] leading-snug ${s.every?.why ? "text-[#B3372B]" : "text-ink/60"}`}>{!s.every ? "The same amount, before you spend it." : s.every.why ?? `Next on ${dayOf(s.every.next)}${s.every.goal ? `, into ${s.goals.find((g) => g.id === s.every!.goal)?.name}` : ""}`}</span></span>
            <span className="btn" data-size="s" data-kind="soft">{s.every ? "Change" : "Set up"}</span>
          </button>
          <div className="grid gap-2.5">
            <p><span className="block text-[18px] font-bold">A share of what comes in</span><span className="block text-[16px] leading-snug text-ink/60">{s.share ? `Get $20, and ${usd(20 * s.share.percent)} goes in.` : "Get paid, and some of it goes in."}</span></p>
            <div role="group" aria-label="How much of it" className="grid grid-cols-5 gap-0.5 rounded-full bg-mist p-1">
              {[0, 5, 10, 20, 50].map((n) => <button key={n} type="button" aria-pressed={(s.share?.percent ?? 0) === n} onClick={() => void act({ do: "save share", percent: n, goal: s.share?.goal })} className="press h-11 rounded-full text-[15px] font-bold tabular-nums text-ink/60 aria-pressed:bg-white aria-pressed:text-night aria-pressed:shadow-[0_1px_4px_rgb(10_10_10/0.14)]">{n ? `${n}%` : "Off"}</button>)}
            </div>
            {s.share && <Into goals={s.goals} value={s.share.goal} onPick={(goal) => void act({ do: "save share", percent: s.share!.percent, goal })} />}
          </div>
        </section>
      </div>
    </main>
  );
}
