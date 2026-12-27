"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Coin } from "@/components/coin/Coin";
import { inked } from "@/components/sky/Ink";
import { centsOf, inDollars, type Draft, type Who } from "@/lib/app/draft";
import { faceWord } from "@/lib/app/face-word";
import type { Every, Friend, Held, Leg, MoneyLine, TextLine } from "@/lib/app/types";
import { dayOf } from "@/lib/app/when";
import { APPS, appOf, handleOf, inWords, shown, type AppId, type Handle } from "@/lib/handles";
import { lookOf, tagOf } from "@/lib/looks";
import { both, eur, pennies, usd } from "@/lib/money";
import { AppMark } from "./AppMark";
import { Hold } from "./Hold";
import { Amount, P, RATE, Sign } from "./Money";
import { useMine } from "./Provider";
import { SayIt } from "./SayIt";
import { ShareClaim } from "./ShareClaim";
import { Sheet } from "./Sheet";
import { Thing } from "./tags";
import { Trip } from "./Trip";
import { ArrowRightIcon, CaretDownIcon, CaretLeftIcon, PlusIcon } from "./icons";

const whoName = (w: Who) => (w.handle ? shown(w.handle) : w.person.name);
const list = (all: string[]) => (all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`);

/** The one place money leaves from: who, how much, read it back, and it goes. */
export function SendSheet() {
  const { view, me, pay, tap, face, useFace: byFace, act, sheet, open: show, sending } = useMine();
  const open = sheet === "send";
  const [draft, setDraft] = useState<Draft | null>(null), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false);
  /** the payment they are saying yes to. It stays on the screen until there is an answer */
  const [asked, setAsked] = useState<typeof view.waiting>(null);
  /** the payment that was just approved, by its lines */
  const [sent, setSent] = useState<{ ids: number[]; legs: Leg[] } | null>(null);
  /** what they typed before it was read back, to change it */
  const typed = useRef<Draft | null>(null);
  useEffect(() => { typed.current = null; setSent(null); setWhy(null); setDraft(sending); }, [sending]);

  const readBack = useCallback(async (d: Draft) => {
    setBusy(true); setWhy(null); setDraft(d);
    const a = await pay(d.who!.handle ?? { person: d.who!.person!.id }, d.cents!, d.note, setWhy, { ask: d.ask, every: d.every });
    setBusy(false);
    if (a?.waiting) { typed.current = d; setDraft(null); setSent(null); }
  }, [pay]);
  const live = asked ?? view.waiting;
  const approve = async () => {
    if (!live || busy) return;
    const from = view.lines.at(-1)?.id ?? 0;
    setBusy(true); setAsked(live);
    const a = live.needs === "face" ? await byFace(live.id) : await tap("yes", live.id);
    setBusy(false);
    const ids = a?.lines.filter((l): l is MoneyLine => l.kind === "money" && l.dir === "out" && l.id > from).map((l) => l.id) ?? [];
    if (ids.length) { typed.current = null; setSent({ ids, legs: live.legs }); }
    // it did not go, and Penny says why
    else if (a) setWhy(a.lines.findLast((l): l is TextLine => l.kind === "text" && l.from === "pennywise" && l.id > from && !l.asks)?.text ?? null);
    setAsked(null);
  };

  const went = sent && sent.ids.map((id) => view.lines.find((l) => l.id === id)).filter((l): l is MoneyLine => l?.kind === "money");
  const now = { check: live, went: live ? null : went, legs: live ? live.legs : went?.length ? sent!.legs : null };
  // while it goes away, what was on it stays
  const last = useRef(now);
  if (open) last.current = now;
  const { check, went: lines, legs } = last.current, step = check ? "check" : legs ? "done" : draft?.who ? "much" : "who";

  /** Not now, or not like this. Then what they typed is there again. */
  const leave = async (change = false) => {
    if (busy) return;
    const back = change ? typed.current : null;
    if (!change) show(null);
    if (live) { setBusy(true); await act({ do: "no", id: live.id }); setBusy(false); }
    typed.current = null;
    setWhy(null); setDraft(back);
  };
  // what was typed is gone from the page, so whoever uses keys starts from what is read back
  const stage = useRef<HTMLDivElement>(null), road = useRef<HTMLDivElement>(null), reading = step === "check" ? check!.id : null;
  useEffect(() => { if (reading && open) stage.current?.focus({ preventScroll: true }); }, [reading, open]);

  const title = step === "who" ? "Who's it for?" : step === "much" ? (draft?.who?.person?.given ? "Who is this?" : "How much?") : step === "check" ? "Is this right?" : "Sent";
  return (
    <Sheet open={open} onClose={() => void leave()} title={title} bare={!!legs}>
      {step === "who" && <WhoStep people={me.people} apps={view.apps} onPick={(who) => { setWhy(null); setDraft({ ...draft, who }); }} />}
      {step === "much" && (draft!.who!.person?.given
        ? <Naming key={draft!.who!.person.id} person={draft!.who!.person} onNamed={(person) => setDraft({ ...draft, who: { person } })} />
        : <MuchStep key={whoName(draft!.who!)} draft={draft!} busy={busy} why={why} setWhy={setWhy} onGo={readBack} onBack={(d) => { setWhy(null); setDraft({ ...d, who: undefined }); }} />)}
      {legs && (
        // one road for both, so the money that rolled across is still there when it lands
        <div ref={stage} tabIndex={-1} className="pt-8 outline-none sm:pt-4">
          {check ? <ReadBack legs={legs} /> : <Went lines={lines!} legs={legs} held={view.held} />}
          <Trip mine={me.look} legs={legs} done={!check} road={road} />
          {check ? (
            <div className="mt-6 grid gap-1">
              {why && <p role="alert" className="enter pb-3 text-center text-[16px] font-medium leading-snug text-[#B3372B]">{why}</p>}
              {check.needs === "yes"
                ? <Hold disabled={busy} onMove={(p) => road.current?.style.setProperty("--p", `${p}`)} onDone={approve}><span>{busy ? "Sending" : <>Hold to send {legs[0].coin ? eur(legs[0].eurCents!) : <P cents={legs.reduce((n, l) => n + l.cents, 0)} />}</>}</span></Hold>
                : <button type="button" disabled={busy || face} onClick={approve} className="btn">{face ? "Waiting" : `Use ${faceWord()}`}</button>}
              <button type="button" disabled={busy} onClick={() => void leave(!!typed.current)} className="quiet mx-auto px-4">{typed.current ? "Change it" : "Not now"}</button>
            </div>
          ) : (
            <div className="enter mt-6 grid gap-3">
              {lines!.length === 1 && !["failed", "back"].includes(lines![0].status) && <SayIt key={lines![0].id} line={lines![0]} />}
              <button type="button" onClick={() => void leave()} className="btn w-full" data-kind="soft">Done</button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

/** Somebody they know, or a username anywhere. */
function WhoStep({ people, apps, onPick }: { people: Friend[]; apps: AppId[]; onPick(w: Who): void }) {
  const [app, setApp] = useState<AppId>(apps[0] ?? "telegram"), [name, setName] = useState(""), [why, setWhy] = useState<string | null>(null);
  const a = appOf(app)!;
  const go = (e: FormEvent) => {
    e.preventDefault();
    const to: Handle | null = handleOf(app, name);
    if (!to) return setWhy(`That isn't a ${a.label} ${a.asks}.`);
    onPick({ handle: to });
  };
  return (
    <div className="enter">
      {people.length > 0 && (
        <div className="no-scrollbar -mx-[30px] mt-4 flex gap-1 overflow-x-auto px-[22px] max-sm:-mx-6 max-sm:px-4">
          {people.map((p) => <button key={p.id} type="button" onClick={() => onPick({ person: p })} className="press winks grid w-[84px] shrink-0 justify-items-center gap-1.5 rounded-[20px] px-1 pb-2 pt-3 text-[15px] font-bold"><Coin look={p.look} size={54} /><span className="w-full truncate text-center">{p.name}</span></button>)}
        </div>
      )}
      <form onSubmit={go} className={people.length ? "mt-5 border-t border-ink/10 pt-5" : "mt-3"}>
        <p className="text-[17px] leading-snug text-ink/60">{people.length ? "Or anyone, by their username." : "Their username is enough. They don't need Pocketpenny yet."}</p>
        <div role="group" aria-label="Where you know them" className="-mx-1 mt-3 flex flex-wrap gap-1.5">
          {APPS.map((x) => {
            const on = apps.includes(x.id);
            return <button key={x.id} type="button" aria-label={on ? x.label : `${x.label}, soon`} aria-pressed={app === x.id} title={on ? x.label : `${x.label}, soon`} onClick={() => { if (!on) return setWhy(`${x.label} is on its way. ${list(apps.map((i) => appOf(i)!.label))} ${apps.length > 1 ? "work" : "works"} today.`); setApp(x.id); setName(""); setWhy(null); }} className={`pick h-11 w-11 shrink-0 ${on ? "" : "opacity-35 grayscale"}`} data-tight><AppMark app={x.id} size={34} /></button>;
          })}
        </div>
        <label className="mt-4 block text-[15px] font-bold" htmlFor="to">Their {a.asks === "username" ? `${a.label} username` : a.asks === "number" ? "phone number" : "email address"}</label>
        <input id="to" value={name} onChange={(e) => { setName(e.target.value); setWhy(null); }} placeholder={a.asks === "username" ? "@username" : a.asks === "number" ? "+1 202 555 0143" : "leo@example.com"} inputMode={a.asks === "number" ? "tel" : a.asks === "username" ? "text" : "email"} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={120} className="field mt-2" />
        <p role="alert" className="min-h-[34px] pt-2 text-[15px] font-medium leading-snug text-[#B3372B]">{why}</p>
        <button type="submit" disabled={!name.trim()} className="btn w-full">Next<ArrowRightIcon /></button>
      </form>
    </div>
  );
}

/** The first time only. They gave themselves that name, so whoever pays them says who they are. */
function Naming({ person, onNamed }: { person: Friend; onNamed(p: Friend): void }) {
  const { act } = useMine();
  const [name, setName] = useState(""), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const now = (await act({ do: "call", id: person.id, name }, setWhy))?.me.people.find((p) => p.id === person.id);
    setBusy(false);
    if (now && !now.given) onNamed(now);
  };
  return (
    <form onSubmit={save} className="enter mt-5">
      <div className="flex items-center gap-4">
        <Coin look={person.look} size={64} />
        <p className="text-[17px] leading-snug text-ink/60">They call themselves <b className="font-bold text-ink">{person.name}</b>. {person.handle ? <>You paid them as <b className="break-words font-bold text-ink">{inWords(person.handle)}</b>.</> : "Anyone can pick a name, so be sure it's them."}</p>
      </div>
      <input autoFocus value={name} maxLength={20} autoComplete="off" autoCapitalize="words" spellCheck={false} aria-label="What you call them" placeholder="What you call them" onChange={(e) => { setName(e.target.value); setWhy(null); }} className="field mt-5" />
      <p role="alert" className="min-h-[34px] pt-2 text-[15px] font-medium leading-snug text-[#B3372B]">{why}</p>
      <button type="submit" disabled={busy || !name.trim()} className="btn w-full">Next<ArrowRightIcon /></button>
    </form>
  );
}

/** What is one tap away, by what they have. With little in there, it is pennies. */
export const quick = (have: number) => (have < 500 ? [5, 25, 100, 200] : have < 5_000 ? [100, 500, 1_000, 2_000] : [500, 1_000, 2_000, 5_000]);
/** Pennies, or dollars for whoever starts with a $ or needs a point. */
export const typing = (v: string) => { const t = v.replace(",", "."); return /^(?:\d{0,6}|\$?\d{0,4}(\.\d{0,2})?)$/.test(t) ? t : null; };
/** What it is the other way round. With nothing typed, what one is worth. */
export const Worth = ({ typed, className = "" }: { typed: string; className?: string }) => { const cents = centsOf(typed); return <p className={`font-medium tabular-nums text-ink/60 ${className}`}>{!cents ? RATE : inDollars(typed) ? `= ${pennies(cents)}` : `= ${usd(cents)}`}</p>; };
/** A big amount to type, with a few of them one tap away. */
export function Much({ value, onChange, label, among, autoFocus }: { value: string; onChange(v: string): void; label: string; among: number[]; autoFocus?: boolean }) {
  const cents = centsOf(value), field = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="much" onPointerDown={(e) => { if (e.target !== field.current) { e.preventDefault(); field.current?.focus(); } }}>
        {!value.startsWith("$") && <span className={value ? "" : "opacity-25"}>{inDollars(value) ? "$" : <Sign />}</span>}
        <input ref={field} autoFocus={autoFocus} inputMode="decimal" autoComplete="off" value={value} placeholder="0" aria-label={label} style={{ width: `${Math.max(1, value.length) * 0.64 - (value.includes(".") ? 0.3 : 0)}em` }} onChange={(e) => { const v = typing(e.target.value); if (v != null) onChange(v); }} />
      </div>
      <Worth typed={value} className="-mt-1 mb-4 text-center text-[16px]" />
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {among.map((q) => <button key={q} type="button" aria-pressed={cents === q} onClick={() => onChange(`${q}`)} className="press h-11 rounded-full bg-mist px-4 text-[16px] font-bold tabular-nums text-ink/70 aria-pressed:bg-night aria-pressed:text-white"><P cents={q} /></button>)}
      </div>
    </>
  );
}

function MuchStep({ draft, busy, why, setWhy, onGo, onBack }: { draft: Draft; busy: boolean; why: string | null; setWhy(w: string | null): void; onGo(d: Draft): void; onBack(d: Draft): void }) {
  const { view, me, open } = useMine(), who = draft.who!, set = !!draft.ask;
  const [much, setMuch] = useState(draft.cents ? `${draft.cents}` : ""), [note, setNote] = useState(draft.note ?? ""), [every, setEvery] = useState<Every | undefined>(who.person ? draft.every : undefined);
  const cents = centsOf(much), d: Draft = { ...draft, cents: cents || undefined, note: note.trim() || undefined, every };
  const short = cents > view.balance || !!why?.includes("have");
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (cents) onGo(d); }} className="enter mt-4">
      <button type="button" disabled={set} onClick={() => onBack(d)} aria-label={set ? undefined : `To ${whoName(who)}. Pick somebody else`} className="press flex w-full items-center gap-3 rounded-[20px] bg-mist py-2 pl-2.5 pr-4 text-left">
        {who.handle ? <AppMark app={who.handle.app} size={40} /> : <Coin look={who.person.look ?? lookOf(who.person.name)} size={42} />}
        <span className="min-w-0 flex-1"><span className="block truncate text-[18px] font-bold leading-snug tracking-[-0.01em]">{whoName(who)}</span>{who.handle && <span className="block truncate text-[14px] leading-snug text-ink/60">{appOf(who.handle.app)!.label}</span>}</span>
        {!set && <span className="flex items-center gap-1 text-[15px] font-bold text-ink/60"><CaretLeftIcon className="h-4 w-4" />Change</span>}
      </button>
      <Much value={much} onChange={(v) => { setMuch(v); setWhy(null); }} label="How many pennies" among={set ? [] : [...new Set([me.usual, ...quick(view.balance)])].slice(0, 4).sort((a, b) => a - b)} autoFocus />
      <p className="mt-3 text-center text-[15px] font-medium tabular-nums text-ink/60">You have {both(view.balance)}</p>
      <label className="field mt-4 flex items-center gap-3 !px-3">
        <Thing key={tagOf(note)} tag={tagOf(note)} size={30} className="enter" />
        <input value={note} maxLength={60} placeholder="What's it for?" aria-label="What it is for" autoComplete="off" onChange={(e) => setNote(e.target.value)} className="h-full min-w-0 flex-1 bg-transparent outline-none" />
      </label>
      {who.person && !set && <HowOften value={every} onPick={(e) => { setEvery(e); setWhy(null); }} />}
      <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${why ? "enter pt-3" : "h-4"}`}>
        <p role="alert" className="min-w-0 flex-1 text-[15px] font-medium leading-snug text-[#B3372B]">{why}</p>
        {why && short && <button type="button" onClick={() => open("add")} className="btn" data-size="s" data-kind="soft"><PlusIcon />Add money</button>}
      </div>
      <button type="submit" disabled={busy || !cents} className={`btn w-full ${why ? "mt-3" : ""}`}>{busy ? "One moment" : <>Next<ArrowRightIcon /></>}</button>
    </form>
  );
}

const OFTEN = { "": "Just once", week: "Every week", month: "Every month" } as const;
/** The phone's own list to pick from, under a label of ours. */
export function HowOften({ value, onPick, never = OFTEN[""] }: { value?: Every; onPick(e?: Every): void; never?: string }) {
  const words = { ...OFTEN, "": never };
  return (
    <label className="field press relative mt-2.5 flex items-center gap-3 !px-3 font-medium focus-within:shadow-[inset_0_0_0_1.5px_rgb(10_10_10/0.7)]">
      <img src="/things/calendar.webp" alt="" width={30} height={30} /><span className="flex-1">{words[value ?? ""]}</span><CaretDownIcon className="mr-1.5 h-4 w-4 text-ink/50" />
      <select aria-label="How often" value={value ?? ""} onChange={(e) => onPick((e.target.value || undefined) as Every | undefined)} className="absolute inset-0 w-full cursor-pointer opacity-0">
        {Object.entries(words).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </label>
  );
}

/** Exactly what will happen, before it does. */
function ReadBack({ legs }: { legs: Leg[] }) {
  const [l] = legs, total = legs.reduce((n, x) => n + x.cents, 0), same = legs.every((x) => x.cents === l.cents);
  const who = l.to ? inWords(l.to) : l.out ? "your own wallet" : list(legs.map((x) => (same ? x.name : `${x.name} ${pennies(x.cents)}`)));
  return (
    <div className="enter px-8 text-center">
      <Amount cents={l.coin ? l.eurCents! : total} euros={!!l.coin} className="text-[clamp(50px,15vw,76px)]" />
      <p className="mx-auto mt-2 max-w-[34ch] break-words text-[21px] font-bold leading-snug tracking-[-0.02em]">to {who}{l.note && !l.out ? ` for ${l.note}` : ""}</p>
      <p className="mx-auto mt-1.5 max-w-[42ch] text-balance text-[16px] leading-snug text-ink/60">
        {l.to ? `It stays in your account until they log in as ${shown(l.to)}. You can call it back any time before that.`
          : l.out ? <>It can&apos;t come back. <span className="break-all">{l.out}</span></>
          : legs.length > 1 && same ? `${both(l.cents)} each.`
          : l.eurCents != null ? `They get ${eur(l.eurCents)}.` : l.coin ? "" : `${pennies(total)}, ${usd(total)} in dollars.`}
        {l.every && <span className="block">Then the same every {l.every}, until you stop it.</span>}
      </p>
    </div>
  );
}

const ENDS: Record<MoneyLine["status"], (n: string, much: string) => string> = {
  going: (n) => `On its way to ${n}.`, unsure: (n) => `Still on its way to ${n}.`, landed: (n) => `${n} has it.`,
  failed: (_, much) => `That didn't go through. Your ${much} never left.`, held: (n) => `It's waiting for ${n}.`, back: (_, much) => `${much} back with you.`,
};
function Went({ lines, legs, held }: { lines: MoneyLine[]; legs: Leg[]; held: Held[] }) {
  const [l] = lines, bad = lines.find((x) => x.status === "failed"), moving = lines.some((x) => x.status === "going" || x.status === "unsure");
  const names = l.to ? shown(l.to) : legs[0].out ? "your wallet" : list(lines.map((x) => x.name)), much = l.coin ? eur(l.eurCents!) : both(lines.reduce((n, x) => n + x.cents, 0));
  const { view } = useMine(), next = legs[0].every && l.status === "landed" ? view.repeats.find((r) => r.person === l.person && r.cents === l.cents)?.next : undefined;
  const said = bad ? ENDS.failed(bad.name, both(bad.cents)) : !moving && lines.length > 1 ? `${names} have it.` : ENDS[l.status](names, much);
  const mine = l.status === "held" ? held.find((h) => l.to && h.to.app === l.to.app && h.to.name === l.to.name && h.cents === l.cents) : undefined;
  // an address does not break, so the words are as big as the longest one lets them be
  const long = Math.max(...said.split(" ").map((w) => w.length));
  return (
    <div className="px-8 text-center [container-type:inline-size]" aria-live="polite">
      <p key={said} style={{ "--fit": `max(20px, ${(160 / long).toFixed(1)}cqw)` } as CSSProperties} className="enter mx-auto text-balance break-words font-display text-[length:min(36px,var(--fit))] font-semibold leading-[1.05] tracking-[-0.02em]">{said}</p>
      {mine && <ShareClaim held={mine} />}
      {l.saved && <p className="enter mt-3 inline-flex items-center gap-2 text-[17px] text-ink/60"><img src={inked("jar")} alt="" width={26} height={32} />{pennies(l.saved)} went into savings.</p>}
      {next && <p className="enter mt-3 text-[17px] text-ink/60">The next one goes on {dayOf(next)}.</p>}
    </div>
  );
}
