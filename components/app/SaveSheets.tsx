"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { centsOf, inDollars } from "@/lib/app/draft";
import { faceWord } from "@/lib/app/face-word";
import type { Every, Savings } from "@/lib/app/types";
import { dayOf } from "@/lib/app/when";
import { GOAL_THINGS, thingOf, type GoalThing } from "@/lib/looks";
import { REAL } from "@/lib/mode";
import { both } from "@/lib/money";
import { inked } from "@/components/sky/Ink";
import { Glass } from "./Glass";
import { Amount, P, Sign, useCount } from "./Money";
import { useMine } from "./Provider";
import { rateOf } from "./rate";
import { Much, quick, typing, Worth } from "./Send";
import { Sheet } from "./Sheet";
import { Either, Why, Words } from "./Sheets";
import { Switch } from "./Switch";
import { CaretDownIcon, PlusIcon } from "./icons";

/** What is in savings and in no goal. */
export const looseIn = (s: Savings) => Math.max(0, s.cents - s.goals.reduce((n, g) => n + g.cents, 0));
export const Pic = ({ thing, size }: { thing?: GoalThing; size: number }) => <img src={thing ? `/things/${thing}.webp` : inked("jar")} alt="" width={size} height={size} className="object-contain" style={{ width: size, height: size }} />;

/** The phone's own list, under a label of ours. */
export function Into({ goals, value, onPick, word = "Into" }: { goals: Savings["goals"]; value?: string; onPick(id?: string): void; word?: string }) {
  const now = goals.find((g) => g.id === value);
  if (!goals.length) return null;
  return (
    <label className="field press relative flex items-center gap-3 !px-3 font-medium focus-within:shadow-[inset_0_0_0_1.5px_rgb(10_10_10/0.7)]">
      <Pic thing={now?.thing} size={30} /><span className="min-w-0 flex-1 truncate"><span className="text-ink/60">{word}</span> {now?.name ?? "Savings"}</span><CaretDownIcon className="mr-1.5 h-4 w-4 text-ink/50" />
      <select aria-label={`${word} which goal`} value={now?.id ?? ""} onChange={(e) => onPick(e.target.value || undefined)} className="absolute inset-0 w-full cursor-pointer opacity-0">
        <option value="">Savings</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
  );
}

/** In or out. What goes in starts earning with one look at their key, and what waits comes out without one. */
export function SaveSheet() {
  const { sheet, open: show, view, act, sign, saving } = useMine(), s = view.savings, open = sheet === "save";
  const [way, setWay] = useState(saving.way), [much, setMuch] = useState(""), [goal, setGoal] = useState<string>(), [earn, setEarn] = useState(false);
  const [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const earns = useRef(false);
  earns.current = s.earning > 0;
  /** it is over: how much, and whether it earns */
  const [done, setDone] = useState<{ cents: number; earns: boolean } | null>(null);
  // it can be lost, so the first time is up to them. After that it is what they did before
  useEffect(() => { setWay(saving.way); setGoal(saving.goal); setMuch(""); setEarn(earns.current); setWhy(null); setDone(null); }, [saving]);
  const cents = centsOf(much), into = way === "in", rate = rateOf(s.rate), can = s.room > 0 && !!rate, shown = useCount(s.cents);
  const has = into ? view.balance : goal ? s.goals.find((g) => g.id === goal)?.cents ?? 0 : looseIn(s);
  const start = async () => { setWhy(null); setBusy(true); const ok = await sign({ do: "earn" }, setWhy); setBusy(false); return !!ok; };
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (!cents || busy) return;
    setWhy(null); setBusy(true);
    if (into) {
      const kept = await act({ do: "save", cents, goal }, setWhy);
      setBusy(false);
      if (kept) setDone({ cents, earns: earn && can ? await start() : false });
    } else {
      const back = await sign({ do: "unsave", cents, goal }, setWhy);
      setBusy(false);
      if (back) setDone({ cents, earns: false });
    }
  };
  const among = into ? quick(view.balance) : [...new Set([...quick(has).filter((q) => q < has).slice(0, 3), has])].filter(Boolean);
  return (
    <Sheet open={open} onClose={() => show(null)} title={done ? (into ? "It's in" : "It's back") : into ? "Put money in" : "Take money out"}>
      {done ? (
        <div className="enter">
          <div className="mt-4 flex items-end justify-center gap-6"><Glass cents={s.cents} className="w-[118px]" /><p className="pb-4"><span className="sr-only">In savings: </span><Amount cents={shown} className="text-[46px]" /></p></div>
          <p className="mt-5 text-center text-[17px] leading-snug text-ink/60">{!into ? `${both(done.cents)} back with the rest of your money.` : done.earns ? `It earns ${rate} a year from now on.` : can && s.waiting ? "It's safe in your account, and not earning yet." : "Nothing spends it until you take it out."}</p>
          <Why>{why}</Why>
          {into && !done.earns && can && s.waiting > 0 && earn && <button type="button" disabled={busy} onClick={async () => { if (await start()) setDone({ ...done, earns: true }); }} className="btn mb-2 w-full">{busy ? "Waiting" : `Let it earn with ${faceWord()}`}</button>}
          <button type="button" onClick={() => show(null)} className="btn w-full" data-kind="soft">Done</button>
        </div>
      ) : (
        <form onSubmit={go} className="enter mt-2">
          <Much value={much} onChange={(v) => { setMuch(v); setWhy(null); }} label="How many pennies" among={among} autoFocus />
          <p className="mb-4 mt-3 text-center text-[15px] font-medium tabular-nums text-ink/60">{into ? `You have ${both(has)}` : `${both(has)} in ${goal ? s.goals.find((g) => g.id === goal)?.name : "there"}`}</p>
          <Into goals={s.goals} value={goal} onPick={(g) => { setGoal(g); setWhy(null); }} word={into ? "Into" : "From"} />
          {into && can && <div className="mt-4"><Switch on={earn} onTurn={setEarn} label={`Earn ${rate} a year`} words="Lent out, so it isn't insured." /></div>}
          {into && can && <button type="button" onClick={() => show("earns")} className="quiet -mb-1">How it earns</button>}
          <Why>{why}</Why>
          {into && !view.balance ? <button type="button" onClick={() => show("add")} className="btn w-full"><PlusIcon />Add money first</button>
            : <button type="submit" disabled={busy || !cents || cents > has} className="btn w-full">{busy ? "One moment" : <>{into ? "Put" : "Take"} {cents ? <P cents={cents} /> : "it"} {into ? "in" : "out"}</>}</button>}
        </form>
      )}
    </Sheet>
  );
}

/** What they save for. */
export function GoalSheet() {
  const { sheet, open: show, view, act, goal: id } = useMine(), open = sheet === "goal", was = view.savings.goals.find((g) => g.id === id);
  const [name, setName] = useState(""), [thing, setThing] = useState<GoalThing | null>(null), [much, setMuch] = useState(""), [why, setWhy] = useState<string | null>(null), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const now = useRef(was);
  now.current = was;
  useEffect(() => { if (!open) return; const g = now.current; setName(g?.name ?? ""); setThing(g?.thing ?? null); setMuch(g?.target ? `${g.target}` : ""); setWhy(null); setSure(false); }, [open, id]);
  const pic = thing ?? thingOf(name);
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    const ok = await act({ do: "goal", ...(was ? { id: was.id } : {}), name, thing: pic, target: centsOf(much) }, setWhy);
    setBusy(false);
    if (ok) show(null);
  };
  const drop = async () => { if (!sure) return setSure(true); if (await act({ do: "no goal", id: was!.id }, setWhy)) show(null); };
  return (
    <Sheet open={open} onClose={() => show(null)} title={was ? was.name : "What's it for?"}>
      <form onSubmit={save} className="mt-5">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Another picture" onClick={() => setThing(GOAL_THINGS[(GOAL_THINGS.indexOf(pic) + 1) % GOAL_THINGS.length])} className="press grid h-[72px] w-[72px] shrink-0 place-items-center rounded-[22px] bg-mist"><span key={pic} className="enter"><Pic thing={pic} size={50} /></span></button>
          <input value={name} maxLength={24} autoComplete="off" aria-label="What it is for" placeholder="Lisbon in May" onChange={(e) => { setName(e.target.value); setWhy(null); }} className="field" />
        </div>
        <label className="field mt-2.5 flex items-center gap-1.5">{!much.startsWith("$") && <span className="text-ink/60">{inDollars(much) ? "$" : <Sign />}</span>}<input value={much} inputMode="decimal" autoComplete="off" maxLength={8} aria-label="How many pennies you need" placeholder="How much you need, if you know" onChange={(e) => { const v = typing(e.target.value); if (v != null) { setMuch(v); setWhy(null); } }} className="h-full min-w-0 flex-1 bg-transparent outline-none" />{centsOf(much) > 0 && <Worth typed={much} className="shrink-0 text-[15px]" />}</label>
        <Why>{why}</Why>
        <button type="submit" disabled={busy || !name.trim()} className="btn w-full">{was ? "Save it" : "Start it"}</button>
        {was && <button type="button" data-sure={sure} onBlur={() => setSure(false)} onClick={() => void drop()} className="quiet mx-auto mt-1 flex">{sure ? (was.cents ? "Sure? What's in it stays in savings" : "Sure?") : "Take it off"}</button>}
      </form>
    </Sheet>
  );
}

const EVERY: readonly (readonly [Every, string])[] = [["week", "Every week"], ["month", "Every month"]];
/** The same amount, by itself, until they stop it. */
export function RegularSheet() {
  const { sheet, open: show, view, act } = useMine(), open = sheet === "regular", { every: was, goals } = view.savings;
  const [much, setMuch] = useState(""), [every, setEvery] = useState<Every>("week"), [goal, setGoal] = useState<string>(), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const now = useRef(was);
  now.current = was;
  useEffect(() => { if (!open) return; const w = now.current; setMuch(w ? `${w.cents}` : ""); setEvery(w?.every ?? "week"); setGoal(w?.goal); setWhy(null); }, [open]);
  const cents = centsOf(much);
  const set = async (n: number) => { setBusy(true); const ok = await act({ do: "save every", cents: n, every, goal }, setWhy); setBusy(false); if (ok) show(null); };
  return (
    <Sheet open={open} onClose={() => show(null)} title="Save automatically">
      <form onSubmit={(e) => { e.preventDefault(); if (cents) void set(cents); }} className="mt-2">
        <Much value={much} onChange={(v) => { setMuch(v); setWhy(null); }} label="How many pennies each time" among={[100, 500, 1_000, 2_000]} autoFocus />
        <div className="mb-4 mt-5 text-center"><Either label="How often" all={EVERY} value={every} onPick={(e) => setEvery(e)} /></div>
        <Into goals={goals} value={goal} onPick={setGoal} />
        <p className="mt-4 text-center text-[16px] leading-snug text-ink/60">{was && was.every === every ? `The next one goes in on ${dayOf(was.next)}.` : `The first one goes in now, then the same every ${every}.`}</p>
        <Why>{why}</Why>
        <button type="submit" disabled={busy || !cents} className="btn w-full">{was ? "Change it" : "Start it"}</button>
        {was && <button type="button" disabled={busy} onClick={() => void set(0)} className="quiet mx-auto mt-1 flex">Stop it</button>}
      </form>
    </Sheet>
  );
}

/** Where the interest comes from, and what can go wrong. Nobody should have to look for this. */
export function EarnsSheet() {
  const { sheet, open: show, view } = useMine(), rate = rateOf(view.savings.rate);
  const says = [
    ["Where it comes from", "Your savings are lent out on Blend, a lending market. Whoever borrows leaves something worth more behind, and pays to borrow. Most of that is yours."],
    ["It moves", rate ? `It's ${rate} a year right now. It goes up when many want to borrow, and down when few do.` : "It goes up when many want to borrow, and down when few do."],
    ["Taking it back", "Any time, all or some. If nearly everything there is lent out that day, you wait until some comes back."],
    ["What can go wrong", "It isn't insured, and it isn't a bank. If Blend breaks or is hacked, you can lose some or all of what earns. Only put in what you could live without."],
    ["Who can move it", "You, with your key. Pocketpenny can't."],
  ];
  return (
    <Sheet open={sheet === "earns"} onClose={() => show(null)} title="How it earns">
      <dl className="mt-3 grid gap-4">{says.map(([k, v]) => <div key={k}><dt className="text-[17px] font-bold tracking-[-0.01em]">{k}</dt><dd className="mt-0.5 text-pretty text-[16px] leading-snug text-ink/60">{v}</dd></div>)}</dl>
      {!REAL && <Words>Here it&apos;s practice money, and so is what it earns.</Words>}
      <div className="mt-6 flex gap-2"><button type="button" onClick={() => show(null)} className="btn flex-1">Got it</button><a href="https://www.blend.capital" target="_blank" rel="noreferrer" className="btn flex-1" data-kind="soft">About Blend</a></div>
    </Sheet>
  );
}
