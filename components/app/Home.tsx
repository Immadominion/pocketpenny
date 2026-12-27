"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Coin } from "@/components/coin/Coin";
import { Someone, type Handle } from "@/components/cast/Someone";
import { helloAt } from "@/components/sky/skies";
import { Sky } from "@/components/sky/Sky";
import { carriedLine } from "@/lib/app/carried";
import { draftOf, usualOf, type Draft } from "@/lib/app/draft";
import { useHidden } from "@/lib/app/hidden";
import type { MoneyLine } from "@/lib/app/types";
import { forgetAsk, payAsk } from "@/lib/app/usePennywise";
import { APPS } from "@/lib/handles";
import { REAL } from "@/lib/mode";
import { eur, usdExact } from "@/lib/money";
import { AppMark } from "./AppMark";
import { Glass } from "./Glass";
import { Amount, P, RATE, Sign, useCount } from "./Money";
import { News } from "./News";
import { useHere, useMine } from "./Provider";
import { MoneyRow, SavedRow, useLink } from "./Rows";
import { rateOf } from "./rate";
import { Tip } from "./Tip";
import { usePlace } from "./usePlace";
import { ArrowDownIcon, CaretRightIcon, EyeIcon, EyeSlashIcon, HandCoinsIcon, PlusIcon, QrIcon, SendIcon, SwapIcon } from "./icons";

/* One screen, like the first page of any bank: what you have and what to do with it, who you pay,
   what you saved, and what happened last. Nothing in it scrolls. */
export default function Home() { return useHere().view ? <Dash /> : null; }
function Dash() {
  const { view, lit, light, payNext } = useMine(), { asked, friend, link } = useLink(), paid = !!asked?.paid;
  useEffect(() => { if (paid) forgetAsk(); }, [paid]);
  // they said they would pay it, so that comes up as soon as they can
  useEffect(() => {
    if (!link || !friend || !payAsk.is() || view.balance < (link.cents ?? 1)) return;
    payAsk.done();
    payNext({ who: { person: friend }, cents: link.cents, note: link.note, ...(link.cents ? { ask: link.id } : {}) });
    // a link without an amount has done all it can once they are asked how much
    if (!link.cents) forgetAsk();
  }, [link, friend, view.balance, payNext]);
  // they are about to pay: the light has done its work
  const waiting = !!view.waiting;
  useEffect(() => { if (waiting && lit === "pay") light(null); }, [waiting, lit, light]);
  return (
    <main className="dash">
      <h1 className="sr-only">Home</h1>
      {lit && <button type="button" aria-label="Skip" className="dim deep" onClick={() => light(null)} />}
      <div className="dash-col"><Balance /><People /></div>
      <div className="dash-col"><Saved /><News className="dash-news" /><Lately /></div>
    </main>
  );
}

/** What you have, and everything there is to do with it. */
function Balance() {
  const { view, me, open, askNext, payNext, lit, light, act } = useMine();
  const place = usePlace(me.look.sky), [hidden, hide] = useHidden(), body = useRef<Handle>(null);
  const cents = view.balance, shown = useCount(cents), euros = me.euros;
  const [rain, setRain] = useState(0), [busy, setBusy] = useState(false), had = useRef(cents);
  useEffect(() => { if (cents > had.current) setRain((n) => n + 1); had.current = cents; }, [cents]);
  // once they are down they are gone, and nobody cheers for ever
  useEffect(() => {
    if (!rain) return;
    body.current?.act("cheer", "grin");
    const t = window.setTimeout(() => { setRain(0); body.current?.act("stand", "smile"); }, 1_800);
    return () => clearTimeout(t);
  }, [rain]);
  // the light moves on as soon as there is money
  useEffect(() => { if (lit === "money" && cents > 0) light("pay"); }, [lit, cents, light]);

  // whoever they began to pay on the front page is who they pay here. Without money yet, that waits for the first press
  const began = useRef<Draft | null>(null), first = useRef(true);
  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    const said = carriedLine();
    if (!said) return;
    began.current = draftOf(said, me.people, usualOf(view.apps));
    if (cents > 0 && !lit && began.current) { payNext(began.current); began.current = null; }
  }, [me.people, view.apps, cents, lit, payNext]);
  const send = () => { light(null); payNext(began.current ?? {}); began.current = null; };

  // practice money comes once, and takes a moment the first time
  const coming = !REAL && me.practised && !cents && !view.lines.some((l) => l.kind === "money"), free = !REAL && !cents && !me.practised, soon = coming || busy;
  const add = async () => { if (!free) return open("add"); setBusy(true); await act({ do: "practice money" }); setBusy(false); };
  const none = !cents && !euros;
  return (
    <section aria-label="Your money" className="card dash-money">
      {place ? <Sky place={place} className="money-sky">
        {rain > 0 && <span key={rain} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">{Array.from({ length: 12 }, (_, i) => <img key={i} src="/things/coin.webp" alt="" className="drop" style={{ left: `${6 + ((i * 37) % 86)}%`, "--d": `${(i % 6) * 0.09}s`, "--t": `${0.8 + (i % 4) * 0.14}s`, "--r": `${(i % 2 ? 1 : -1) * (180 + i * 40)}deg` } as CSSProperties} />)}</span>}
        <div className="flex items-start justify-between gap-3">
          <p className="flex min-w-0 items-center text-[17px] font-bold sm:text-[18px]"><span className="truncate">{helloAt(new Date().getHours())}, {me.name}</span>
            <button type="button" onClick={hide} aria-label={hidden ? "Show what I have" : "Hide what I have"} className="press -my-2 grid h-11 w-11 shrink-0 place-items-center">{hidden ? <EyeSlashIcon /> : <EyeIcon />}</button></p>
          <button type="button" onClick={() => open("link")} className="chip press"><QrIcon className="h-[18px] w-[18px]" />Your link</button>
        </div>
        <h2 className="money-much"><span className="sr-only">You have </span>{hidden ? <span className="amount"><Sign /><span aria-label="hidden" className="tracking-[0.04em]">••••</span></span> : <Amount cents={shown} />}</h2>
        <div className="flex min-h-[28px] flex-wrap items-center gap-x-3 gap-y-1.5 text-[16px] font-medium">
          {view.swap && <button type="button" data-swap onClick={() => open("swap")} className="chip press">{view.swap.much} XLM<SwapIcon className="h-4 w-4" /><P cents={view.swap.cents} /></button>}
          <span className="tabular-nums">{!hidden && <b className="mr-3 font-bold">{usdExact(shown)}{euros > 0 && ` and ${eur(euros)}`}</b>}<span className="opacity-80">{REAL ? RATE : <><span className="max-sm:hidden">{RATE}, </span>practice money</>}</span></span>
        </div>
        <Someone ref={body} look={me.look} size="var(--me)" className="money-me" />
      </Sky> : <div className="money-sky" />}
      <div className="does">
        <Does icon={<SendIcon className="h-6 w-6" />} main={!none} onClick={send} lit={lit === "pay" && <Tip side="below" nudge={104} onSkip={() => light(null)} more={me.people.length ? "Somebody you know, or any username." : "Any username will do. They don't need Pocketpenny yet."}>Now send some to a friend</Tip>}>Send</Does>
        <Does icon={<PlusIcon className="h-6 w-6" />} main={none} disabled={soon} onClick={() => void add()} lit={lit === "money" && !soon && <Tip side="below" nudge={20} onSkip={() => light(null)} more={REAL ? "A dollar is 100 pennies, and plenty to start." : "It isn't real, so nothing can go wrong."}>{REAL ? "Put some money in" : "Have some practice money"}</Tip>}>{soon ? "On its way" : free ? "Take 2,000" : "Add money"}</Does>
        <Does icon={<HandCoinsIcon className="h-6 w-6" />} onClick={() => askNext({})}>Ask</Does>
        <Does icon={<ArrowDownIcon className="h-6 w-6" />} disabled={none} onClick={() => open("out")}>Take out</Does>
      </div>
    </section>
  );
}
const Does = ({ icon, children, main, lit, disabled, onClick }: { icon: ReactNode; children: string; main?: boolean; lit?: ReactNode; disabled?: boolean; onClick(): void }) => (
  <span className={lit ? "lit" : ""}>
    <button type="button" onClick={onClick} disabled={disabled} className="btn does-one" data-kind={main ? undefined : "soft"}>{icon}{children}</button>
    {lit}
  </span>
);

/** Whoever you know is one press from being paid. */
function People() {
  const { me, view, payNext } = useMine(), some = APPS.filter((a) => view.apps.includes(a.id)).slice(0, 5);
  if (!me.people.length) return (
    <section aria-label="Send to" className="card dash-people flex items-center gap-4 !px-5">
      <span className="flex shrink-0 max-sm:hidden">{some.map((a, n) => <AppMark key={a.id} app={a.id} size={42} className={n ? "-ml-3" : ""} />)}</span>
      <p className="min-w-0 flex-1 text-[16px] leading-snug"><b className="block text-[18px] tracking-[-0.01em]">Pay any username</b><span className="text-ink/60">They log in, and it&apos;s theirs.</span></p>
      <button type="button" onClick={() => payNext({})} className="btn shrink-0" data-size="s">Pick someone</button>
    </section>
  );
  return (
    <section aria-label="Send to" className="card dash-people">
      <header className="dash-head"><h2>Send to</h2><Link href="/app/people" className="quiet">Everyone</Link></header>
      <div className="no-scrollbar flex overflow-x-auto px-2">
        <button type="button" onClick={() => payNext({})} className="who press"><span className="grid h-[52px] w-[52px] place-items-center rounded-full bg-mist text-ink/70"><PlusIcon className="h-5 w-5" /></span>New</button>
        {me.people.map((p) => <button key={p.id} type="button" onClick={() => payNext({ who: { person: p } })} className="who winks press"><Coin look={p.look} size={52} /><span className="w-full truncate text-center">{p.name}</span></button>)}
      </div>
    </section>
  );
}

function Saved() {
  const { savings: s } = useMine().view, [hidden] = useHidden(), shown = useCount(s.cents), rate = rateOf(s.rate);
  return (
    <Link href="/app/savings" className="card dash-saved press">
      <Glass cents={s.cents} className="w-[46px] shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold text-ink/60">Savings</span>
        <span className="amount block text-[28px]">{hidden ? "••••" : <Amount cents={shown} />}</span>
      </span>
      <span className="text-right text-[14px] font-medium leading-snug text-ink/60">{rate && <b className="block text-[17px] font-bold text-jade-600">{rate}</b>}{!s.cents ? (rate ? "a year right now" : "Start saving") : !rate ? "" : s.earning ? "a year right now" : "if you let it earn"}</span>
      <CaretRightIcon className="h-4 w-4 shrink-0 text-ink/40" />
    </Link>
  );
}

const ROW = 62;
/** As many of the last payments as there is room for, and never half of one. */
function Lately() {
  const { view } = useMine(), [hidden] = useHidden(), box = useRef<HTMLDivElement>(null), [fits, setFits] = useState(3);
  const all = view.lines.filter((l) => l.kind !== "text").slice(-12).reverse();
  useLayoutEffect(() => {
    const el = box.current!, look = () => setFits(Math.max(1, Math.floor((el.clientHeight + 2) / ROW))), ro = new ResizeObserver(look);
    look();
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <section aria-labelledby="lately" className="card dash-lately">
      <header className="dash-head"><h2 id="lately">Lately</h2>{all.length > 0 && <Link href="/app/history" className="quiet">See all</Link>}</header>
      <div ref={box} className="relative min-h-0 flex-1">
        {all.length ? <ul className="absolute inset-x-1.5 top-0">{all.slice(0, fits).map((l) => (l.kind === "saved" ? <SavedRow key={l.id} line={l} slim hide={hidden} /> : <MoneyRow key={l.id} line={l} slim hide={hidden} />))}</ul>
          : <p className="absolute inset-0 grid place-items-center px-6 text-center text-[16px] leading-snug text-ink/60">What you send and get shows up here.</p>}
      </div>
    </section>
  );
}
