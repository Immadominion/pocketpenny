"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Coin, PENNYWISE } from "@/components/coin/Coin";
import { centsOf, draftOf, exampleOf, noSuch, usualOf, type Draft, type Who } from "@/lib/app/draft";
import { askOf } from "@/lib/app/ask";
import { faceWord } from "@/lib/app/face-word";
import type { Every, Friend, Held, Leg, MoneyLine } from "@/lib/app/types";
import { dayOf } from "@/lib/app/when";
import { APPS, appOf, handleOf, inWords, shown, type AppId, type Handle } from "@/lib/handles";
import { lookOf, tagOf } from "@/lib/looks";
import { eur, pennies, short, usd } from "@/lib/money";
import { AppMark } from "./AppMark";
import { Hold } from "./Hold";
import { Amount } from "./Money";
import { useMine } from "./Provider";
import { SayIt } from "./SayIt";
import { Thing } from "./tags";
import { Trip } from "./Trip";
import { ArrowRightIcon, ArrowUpIcon, CaretDownIcon, CheckIcon, CopyIcon, LinkIcon, PlusIcon, XIcon } from "./icons";

export type PayBoxHandle = { pay(d: Draft): void; type(line: string): void; focus(): void };
const whoName = (w: Who) => (w.handle ? shown(w.handle) : w.person.name);
const list = (all: string[]) => (all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`);

/** The one place money leaves from. Type a line, or pick somebody, and it is read back before it goes. */
export const PayBox = forwardRef<PayBoxHandle, { picked?: string; onPicked(id?: string): void; lit?: ReactNode }>(function PayBox({ onPicked, lit }, ref) {
  const { view, me, ghost, unsent, resend, send, pay, tap, face, useFace: byFace, act, sheet, askNext } = useMine();
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** the payment they are saying yes to. It stays on the screen until there is an answer */
  const [asked, setAsked] = useState<typeof view.waiting>(null);
  /** the payment that was just approved, by its lines */
  const [sent, setSent] = useState<{ ids: number[]; legs: Leg[] } | null>(null);
  /** what was said before they last wrote, so only the answer to that is shown */
  const [since, setSince] = useState(Infinity);
  const line = useRef<HTMLInputElement>(null), road = useRef<HTMLDivElement>(null);
  const waiting = view.waiting;
  const lastId = view.lines.at(-1)?.id ?? 0;

  useImperativeHandle(ref, () => ({
    pay: (d) => { setSent(null); setWhy(null); setDraft(d); },
    type: (said) => { setText(said); line.current?.focus({ preventScroll: true }); },
    focus: () => line.current?.focus(),
  }), []);
  useEffect(() => onPicked(draft?.who?.person?.id), [draft, onPicked]);

  // "/" goes to the box from anywhere
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      e.preventDefault();
      line.current?.focus();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const readBack = useCallback(async (d: Draft) => {
    if (!d.who || !d.cents || d.who.person?.given) return setDraft(d);
    setBusy(true); setWhy(null);
    const a = await pay(d.who.handle ?? { person: d.who.person!.id }, d.cents, d.note, setWhy, { ask: d.ask, every: d.every });
    setBusy(false);
    if (a?.waiting) { setDraft(null); setText(""); setSince(Infinity); }
    else setDraft(d);
  }, [pay]);

  const go = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy || ghost) return;
    setSent(null); setWhy(null);
    const wants = askOf(text, me.people);
    if (wants) { setText(""); return askNext(wants); }
    const d = draftOf(text, me.people, usualOf(view.apps));
    if (d) { setSince(Infinity); return void readBack(d); }
    const no = noSuch(text, usualOf(view.apps));
    if (no) return setWhy(no);
    setSince(lastId);
    void send(text.trim());
    setText("");
  };

  const approve = async () => {
    if (!waiting || busy) return;
    const legs = waiting.legs, from = lastId;
    setBusy(true); setAsked(waiting);
    const a = waiting.needs === "face" ? await byFace(waiting.id) : await tap("yes", waiting.id);
    setBusy(false);
    const ids = a?.lines.filter((l): l is MoneyLine => l.kind === "money" && l.dir === "out" && l.id > from).map((l) => l.id) ?? [];
    if (ids.length) { setSent({ ids, legs }); setSince(Infinity); }
    else setSince(from);
    setAsked(null);
  };

  const answer = view.lines.findLast((l) => l.kind === "text" && l.from === "pennywise" && l.id > since);
  const went = sent && sent.ids.map((id) => view.lines.find((l) => l.id === id)).filter((l): l is MoneyLine => l?.kind === "money");
  const check = asked ?? (ghost ? null : waiting);
  const mode = check ? "check" : went?.length ? "done" : draft ? "fill" : "line";
  const leave = () => { setSince(Infinity); return act({ do: "no", id: check!.id }); };
  const stage = useRef<HTMLDivElement>(null), out = useRef(leave);
  out.current = leave;
  // what was typed is gone from the page, so whoever uses keys starts from what is read back. Escape is "Not now"
  const reading = mode === "check" ? check!.id : null, stay = busy || !!sheet;
  useEffect(() => { if (reading) stage.current?.focus({ preventScroll: true }); }, [reading]);
  useEffect(() => {
    if (!reading || stay) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && void out.current().then(() => setTimeout(() => line.current?.focus({ preventScroll: true }), 50));
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [reading, stay]);
  // one road for both, so the money that rolled across is still there when it lands
  const legs = check ? check.legs : mode === "done" ? sent!.legs : null;

  return (
    <Grow className={lit ? "lit" : ""} under={lit} at={mode}>
      {mode === "line" && (
        <div className="enter">
          <form onSubmit={go} className="relative flex h-[84px] items-center pl-7 pr-4">
            {!text && <Hint people={me.people} onTake={(t) => setText(t)} box={line} />}
            <input
              ref={line}
              value={text}
              onChange={(e) => { setText(e.target.value.replace(/^\//, "")); setWhy(null); }}
              aria-label="Who are we paying, and how much?"
              autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go" maxLength={200}
              className="h-full min-w-0 flex-1 text-[20px] font-medium tracking-[-0.01em] sm:text-[24px]"
            />
            <button type="submit" aria-label="Go" disabled={!text.trim() || busy || !!ghost} className="btn btn-round !min-h-[54px] !w-[54px] !rounded-full"><ArrowUpIcon className="h-6 w-6" /></button>
          </form>
          {(ghost || answer?.kind === "text" || why) && (
            <div className="enter flex items-start gap-3 px-6 pb-6" aria-live="polite">
              <Coin look={PENNYWISE} size={34} className="mt-1" />
              <p className="max-w-[52ch] rounded-[20px] rounded-tl-[6px] bg-mist px-4 py-2.5 text-[17px] leading-snug">
                {ghost ? <span className="typing" aria-label="Thinking"><i /><i /><i /></span> : why ?? (answer as { text: string }).text}
              </p>
            </div>
          )}
          {unsent.map((t) => (
            <p key={t.key} className="flex items-center gap-3 px-7 pb-4 text-[16px] text-ink/60"><span className="truncate">{t.text}</span><button type="button" onClick={() => void resend(t)} className="quiet shrink-0 !text-ink">Try again</button></p>
          ))}
        </div>
      )}

      {mode === "fill" && <Fill key={draft!.who ? whoName(draft!.who) : "new"} draft={draft!} people={me.people} apps={view.apps} busy={busy} why={why} setWhy={setWhy} onGo={readBack} onClose={() => { setDraft(null); setWhy(null); }} />}

      {legs && (
        <div ref={stage} tabIndex={-1} className="px-6 pb-7 pt-7 outline-none sm:px-10">
          {mode === "check" ? <ReadBack legs={legs} /> : <Went lines={went!} legs={sent!.legs} held={view.held} />}
          <Trip mine={me.look} legs={legs} done={mode === "done"} road={road} />
          {mode === "check" ? (
            <div className="mt-6 grid gap-1">
              {check!.needs === "yes" ? (
                <Hold disabled={busy} onMove={(p) => road.current?.style.setProperty("--p", `${p}`)} onDone={approve}><span>{busy ? "Sending" : `Hold to send ${legs[0].coin ? eur(legs[0].eurCents!) : usd(legs.reduce((n, l) => n + l.cents, 0))}`}</span></Hold>
              ) : (
                <button type="button" disabled={busy || face} onClick={approve} className="btn">{face ? "Waiting" : `Use ${faceWord()}`}</button>
              )}
              <button type="button" disabled={busy} onClick={() => void leave()} className="quiet mx-auto px-4">Not now</button>
            </div>
          ) : (
            <div className="enter mt-6 grid gap-3">
              {went!.length === 1 && !["failed", "back"].includes(went![0].status) && <SayIt key={went![0].id} line={went![0]} />}
              <button type="button" onClick={() => { setSent(null); setTimeout(() => line.current?.focus(), 0); }} className="quiet mx-auto px-4">Done</button>
            </div>
          )}
        </div>
      )}
    </Grow>
  );
});

/** The box, as tall as what is in it, getting there in one move. */
function Grow({ children, className, under, at }: { children: ReactNode; className: string; under?: ReactNode; at: string }) {
  const inner = useRef<HTMLDivElement>(null), outer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => { if (outer.current && inner.current) outer.current.style.height = `${inner.current.offsetHeight}px`; });
    ro.observe(inner.current!);
    return () => ro.disconnect();
  }, []);
  // all of it on the screen, whatever just opened, and never past its own top
  useEffect(() => {
    if (at === "line") return;
    const t = window.setTimeout(() => {
      const top = outer.current!.getBoundingClientRect().top, tabs = document.querySelector(".nav-links")?.getBoundingClientRect().top ?? 0;
      // on a phone the tabs lie over the bottom of the page
      const over = top + inner.current!.offsetHeight + 28 - (tabs > window.innerHeight / 2 ? tabs : window.innerHeight);
      const by = top < 72 ? top - 92 : over > 0 ? Math.min(over, top - 92) : 0;
      if (by) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }, 240); // once it has grown, because a page cannot scroll past its own end
    return () => clearTimeout(t);
  }, [at]);
  return <div className={className}><section ref={outer} aria-label="Pay" className="box"><div ref={inner}>{children}</div></section>{under}</div>;
}

/** An example they could really send: whole dollars, and no more than they have. */
export const within = (dollars: number, have: number) => (have < 100 ? dollars : Math.min(dollars, Math.floor(have / 100)));

/** Ideas for what to type, one after another. Tab takes the one that is showing. */
function Hint({ people, onTake, box }: { people: Friend[]; onTake(t: string): void; box: React.RefObject<HTMLInputElement | null> }) {
  const { me, view } = useMine(), who = exampleOf(view.apps, me.name), have = view.balance;
  // only an app that is on, and only where a bare @ would be taken for another one
  const other = view.apps.find((a) => appOf(a)!.asks === "username" && a !== usualOf(view.apps)), on = other && appOf(other)!.label;
  const ideas = useMemo(() => [
    ["Who are we paying?", ""], [`${who} ${within(20, have)} for lunch`, "@"], ...people.filter((p) => !p.given).slice(0, 2).map((p, i) => { const t = `${p.name.toLowerCase()} ${i ? `${within(12, have)} for the taxi` : `${within(15, have)} for coffee`}`; return [t, t]; }), ...(on ? [[`${who} on ${on} ${within(5, have)}`, "@"]] : []),
  ], [people, who, have, on]);
  const [n, setN] = useState(0);
  useEffect(() => { const t = window.setInterval(() => document.visibilityState === "visible" && setN((i) => i + 1), 3_400); return () => clearInterval(t); }, []);
  const [said, take] = ideas[n % ideas.length];
  useEffect(() => {
    const el = box.current;
    if (!el || !take) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Tab" && !e.shiftKey && !el.value) { e.preventDefault(); onTake(take); } };
    el.addEventListener("keydown", key);
    return () => el.removeEventListener("keydown", key);
  }, [box, take, onTake]);
  return <span aria-hidden className="hint text-[20px] font-medium tracking-[-0.01em] sm:text-[24px]"><span key={n}>{said}{take.length > 1 && <kbd className="key hidden sm:inline-grid">tab</kbd>}</span></span>;
}

/** The first time only. They gave themselves that name, so whoever pays them says who they are. */
function Naming({ person, onClose, onNamed }: { person: Friend; onClose(): void; onNamed(p: Friend): void }) {
  const { act } = useMine();
  const [name, setName] = useState(""), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const now = (await act({ do: "call", id: person.id, name }, undefined, setWhy))?.me.people.find((p) => p.id === person.id);
    setBusy(false);
    if (now && !now.given) onNamed(now);
  };
  return (
    <form onSubmit={save} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} className="enter px-6 pb-6 pt-5 sm:px-9 sm:pb-8 sm:pt-7">
      <div className="flex items-start gap-4">
        <Coin look={person.look} size={72} />
        <div className="min-w-0 flex-1 pt-1">
          <h2 className="font-display text-[26px] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[30px]">Who is this to you?</h2>
          <p className="mt-1.5 max-w-[42ch] text-[16px] leading-snug text-ink/60">They call themselves {person.name}. {person.handle ? <>You paid them as <b className="break-words font-bold text-ink">{inWords(person.handle)}</b>.</> : "Anyone can pick a name, so be sure it's them."}</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="press -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-mist text-ink/70"><XIcon className="h-4 w-4" /></button>
      </div>
      <div className="mt-5 flex items-center gap-3 border-t border-ink/10 pt-4">
        <input autoFocus value={name} maxLength={20} autoComplete="off" autoCapitalize="words" spellCheck={false} aria-label="What you call them" placeholder="What you call them" onChange={(e) => { setName(e.target.value); setWhy(null); }} className="h-12 min-w-0 flex-1 text-[22px] font-bold tracking-[-0.02em]" />
        <button type="submit" disabled={busy || !name.trim()} className="btn !min-h-[50px]">Next<ArrowRightIcon /></button>
      </div>
      {why && <p role="alert" className="enter mt-3 text-[16px] font-medium text-[#B3372B]">{why}</p>}
    </form>
  );
}

/** What is one tap away, by what they have. With little in there, it is pennies. */
const quick = (have: number) => (have < 500 ? [1, 5, 25, 100] : have < 5_000 ? [100, 500, 1_000, 2_000] : [500, 1_000, 2_000, 5_000]);
/** What the line did not say yet. */
function Fill({ draft, people, apps, busy, why, setWhy, onGo, onClose }: { draft: Draft; people: Friend[]; apps: AppId[]; busy: boolean; why: string | null; setWhy(w: string | null): void; onGo(d: Draft): void; onClose(): void }) {
  const { view, open } = useMine();
  const [who, setWho] = useState<Who | undefined>(draft.who);
  const [app, setApp] = useState<AppId>(draft.who?.handle?.app ?? apps[0] ?? "telegram");
  const [name, setName] = useState(""), [much, setMuch] = useState(draft.cents ? `${draft.cents % 100 ? (draft.cents / 100).toFixed(2) : draft.cents / 100}` : ""), [note, setNote] = useState(draft.note ?? ""), [every, setEvery] = useState<Every | undefined>(draft.every);
  const amount = useRef<HTMLInputElement>(null);
  const a = appOf(app)!, cents = centsOf(much), typed: Handle | null = name ? handleOf(app, name) : null;
  const like = name && !who ? people.filter((p) => p.name.toLowerCase().startsWith(name.replace(/^@/, "").toLowerCase())).slice(0, 4) : !who ? people.slice(0, 5) : [];

  const whole = (to: Who): Draft => ({ who: to, cents, note: note.trim() || undefined, ask: draft.ask, ...(to.person ? { every } : {}) });
  const go = (e: FormEvent) => {
    e.preventDefault();
    const to = who ?? (typed ? { handle: typed } : undefined);
    if (!to) return setWhy(name ? `That isn't a ${a.label} ${a.asks}.` : "Who is it for?");
    if (!cents) { setWhy(null); return amount.current?.focus(); }
    setWho(to);
    onGo(whole(to));
  };
  if (who?.person?.given) return <Naming person={who.person} onClose={onClose} onNamed={(person) => { setWho({ person }); if (cents) onGo(whole({ person })); }} />;
  return (
    <form onSubmit={go} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} className="enter px-6 pb-6 pt-5 sm:px-9 sm:pb-8 sm:pt-7">
      <div className="flex min-h-[48px] items-center gap-3">
        {who ? (
          <>
            {who.handle ? <AppMark app={who.handle.app} size={40} /> : <Coin look={who.person.look ?? lookOf(who.person.name)} size={40} />}
            <p className="min-w-0 flex-1 truncate text-[20px] font-bold tracking-[-0.02em]">{whoName(who)}{who.handle && who.handle.app !== "email" && <span className="font-medium text-ink/50"> on {appOf(who.handle.app)!.label}</span>}</p>
          </>
        ) : (
          <>
            <AppMark app={app} size={40} className="enter" key={app} />
            <input autoFocus value={name} onChange={(e) => { setName(e.target.value); setWhy(null); }} aria-label={`Their ${a.label} ${a.asks}`} placeholder={a.asks === "username" ? "@username" : a.asks === "number" ? "+1 202 555 0143" : "leo@example.com"} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={120} className="h-12 min-w-0 flex-1 text-[22px] font-bold tracking-[-0.02em]" />
          </>
        )}
        <button type="button" aria-label="Close" onClick={onClose} className="press -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-mist text-ink/70"><XIcon className="h-4 w-4" /></button>
      </div>

      {!who && (
        <>
          <div role="group" aria-label="Where you know them" className="no-scrollbar -mx-6 mt-4 flex gap-2 overflow-x-auto px-6 py-1 sm:-mx-9 sm:px-9">
            {APPS.map((x) => {
              const on = apps.includes(x.id);
              return (
                <button key={x.id} type="button" aria-pressed={app === x.id} title={on ? x.label : `${x.label}, soon`} onClick={() => { if (!on) return setWhy(`${x.label} is on its way. ${list(apps.map((i) => appOf(i)!.label))} ${apps.length > 1 ? "work" : "works"} today.`); setApp(x.id); setWhy(null); }} className={`pick shrink-0 ${on ? "" : "opacity-35 grayscale"}`}>
                  <AppMark app={x.id} size={38} />
                </button>
              );
            })}
          </div>
          {like.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {like.map((p) => <button key={p.id} type="button" onClick={() => { setWho({ person: p }); setTimeout(() => amount.current?.focus(), 0); }} className="press winks flex h-11 items-center gap-2 rounded-full bg-mist pl-2 pr-4 text-[16px] font-bold"><Coin look={p.look} size={28} />{p.name}</button>)}
            </div>
          )}
        </>
      )}

      <label className="mt-5 flex items-baseline">
        <span className={`amount text-[76px] sm:text-[100px] ${much ? "" : "opacity-25"}`}>$</span>
        <input ref={amount} autoFocus={!!who} inputMode="decimal" value={much} placeholder="0" aria-label="How much, in dollars" maxLength={7} onChange={(e) => { const v = e.target.value.replace(",", "."); if (/^\d{0,4}(\.\d{0,2})?$/.test(v)) { setMuch(v); setWhy(null); } }} className="amount h-[84px] min-w-0 flex-1 text-[76px] sm:h-[108px] sm:text-[100px]" />
      </label>
      <div className="flex flex-wrap items-center gap-1.5">
        {!draft.ask && quick(view.balance).map((q) => <button key={q} type="button" aria-pressed={cents === q} onClick={() => { setMuch(q % 100 ? (q / 100).toFixed(2) : `${q / 100}`); setWhy(null); }} className="press h-11 rounded-full bg-mist px-4 text-[16px] font-bold tabular-nums text-ink/70 aria-pressed:bg-night aria-pressed:text-white">{short(q)}</button>)}
        {pennies(cents) && <span key={cents} className="enter self-center pl-2 text-[16px] text-ink/60">{pennies(cents)}</span>}
        {who?.person && !draft.ask && <HowOften value={every} onPick={(e) => { setEvery(e); setWhy(null); }} />}
      </div>
      <label className="mt-5 flex items-center gap-3 border-t border-ink/10 pt-4">
        <Thing key={tagOf(note)} tag={tagOf(note)} size={30} className="enter" />
        <input value={note} maxLength={60} placeholder="What's it for?" aria-label="What it is for" onChange={(e) => setNote(e.target.value)} className="h-11 min-w-0 flex-1 text-[19px] font-medium" />
        <button type="submit" disabled={busy} className="btn !min-h-[50px]">{busy ? "One moment" : <>Next<ArrowRightIcon /></>}</button>
      </label>
      <div className={`flex min-h-0 flex-wrap items-center gap-x-4 gap-y-2 ${why ? "enter pt-3" : ""}`}>
        <p role="alert" className="text-[16px] font-medium text-[#B3372B]">{why}</p>
        {why && cents > view.balance && <button type="button" onClick={() => open("add")} className="btn" data-size="s" data-kind="soft"><PlusIcon />Add money</button>}
      </div>
    </form>
  );
}

const OFTEN = { "": "Just once", week: "Every week", month: "Every month" } as const;
/** The phone's own list to pick from, under a label of ours. */
function HowOften({ value, onPick }: { value?: Every; onPick(e?: Every): void }) {
  return (
    <label className={`press relative flex h-11 items-center gap-1.5 rounded-full pl-2.5 pr-4 text-[16px] font-bold sm:ml-auto ${value ? "bg-night text-white" : "bg-mist text-ink/70"}`}>
      <img src="/things/calendar.webp" alt="" width={26} height={26} />{OFTEN[value ?? ""]}<CaretDownIcon className="h-3.5 w-3.5 opacity-60" />
      <select aria-label="How often" value={value ?? ""} onChange={(e) => onPick((e.target.value || undefined) as Every | undefined)} className="absolute inset-0 cursor-pointer opacity-0">
        {Object.entries(OFTEN).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </label>
  );
}

/** Exactly what will happen, before it does. */
function ReadBack({ legs }: { legs: Leg[] }) {
  const [l] = legs, total = legs.reduce((n, x) => n + x.cents, 0), same = legs.every((x) => x.cents === l.cents);
  const who = l.to ? inWords(l.to) : l.out ? "your own wallet" : list(legs.map((x) => (same ? x.name : `${x.name} ${usd(x.cents)}`)));
  return (
    <div className="enter text-center">
      <Amount cents={l.coin ? l.eurCents! : total} sign={l.coin ? "€" : "$"} className="text-[84px] sm:text-[112px]" />
      <p className="mx-auto mt-2 max-w-[34ch] break-words text-[21px] font-bold leading-snug tracking-[-0.02em]">to {who}{l.note && !l.out ? ` for ${l.note}` : ""}</p>
      <p className="mx-auto mt-1.5 max-w-[42ch] text-balance text-[16px] leading-snug text-ink/60">
        {l.to ? `It stays in your account until they sign in as ${shown(l.to)}. You can call it back any time before that.`
          : l.out ? <>It can&apos;t come back. <span className="break-all">{l.out}</span></>
          : legs.length > 1 && same ? `${usd(l.cents)} each.`
          : l.eurCents != null ? `They get ${eur(l.eurCents)}.` : pennies(total)}
        {l.every && <span className="block">Then the same every {l.every}, until you stop it.</span>}
      </p>
    </div>
  );
}

const ENDS: Record<MoneyLine["status"], (n: string, much: string) => string> = {
  going: (n) => `On its way to ${n}.`, unsure: (n) => `Still on its way to ${n}.`, landed: (n) => `${n} has it.`,
  failed: (_, much) => `That didn't go through. Your ${much} never left.`, held: (n) => `It's waiting for ${n}.`, back: (_, much) => `Your ${much} is back.`,
};
function Went({ lines, legs, held }: { lines: MoneyLine[]; legs: Leg[]; held: Held[] }) {
  const [l] = lines, bad = lines.find((x) => x.status === "failed"), moving = lines.some((x) => x.status === "going" || x.status === "unsure");
  const names = l.to ? shown(l.to) : legs[0].out ? "your wallet" : list(lines.map((x) => x.name)), much = l.coin ? eur(l.eurCents!) : usd(lines.reduce((n, x) => n + x.cents, 0));
  const { view } = useMine(), next = legs[0].every && l.status === "landed" ? view.repeats.find((r) => r.person === l.person && r.cents === l.cents)?.next : undefined;
  const said = bad ? ENDS.failed(bad.name, usd(bad.cents)) : !moving && lines.length > 1 ? `${names} have it.` : ENDS[l.status](names, much);
  const mine = l.status === "held" ? held.find((h) => l.to && h.to.app === l.to.app && h.to.name === l.to.name && h.cents === l.cents) : undefined;
  // an address does not break, so the words are as big as the longest one lets them be
  const long = Math.max(...said.split(" ").map((w) => w.length));
  return (
    <div className="text-center [container-type:inline-size]" aria-live="polite">
      <p key={said} style={{ "--fit": `max(20px, ${(160 / long).toFixed(1)}cqw)` } as CSSProperties} className={`enter mx-auto text-balance break-words font-display text-[length:min(34px,var(--fit))] font-semibold leading-[1.05] tracking-[-0.02em] sm:text-[length:min(44px,var(--fit))] ${long < 17 ? "max-w-[18ch]" : ""}`}>{said}</p>
      {mine && <ShareClaim held={mine} />}
      {l.saved && <p className="enter mt-3 inline-flex items-center gap-2 text-[17px] text-ink/60"><img src="/things/jar.webp" alt="" width={30} height={30} />{pennies(l.saved)} went in your jar.</p>}
      {next && <p className="enter mt-3 text-[17px] text-ink/60">The next one goes on {dayOf(next)}.</p>}
    </div>
  );
}

/** Tells them there is money: the app where they have that name, or the link on its own. */
export function ShareClaim({ held, small }: { held: Held; small?: boolean }) {
  const [copied, setCopied] = useState(false), [paste, setPaste] = useState(false);
  useEffect(() => { if (!copied) return; const t = window.setTimeout(() => { setCopied(false); setPaste(false); }, paste ? 9_000 : 1_800); return () => clearTimeout(t); }, [copied, paste]);
  const link = `${window.location.origin}/claim#c=${held.code}`, a = appOf(held.to.app)!;
  const words = `I sent you ${usd(held.cents)}${held.note ? ` for ${held.note}` : ""}. Sign in as ${shown(held.to)} and it's yours: ${link}`;
  const copy = () => void navigator.clipboard.writeText(words).then(() => setCopied(true), () => {});
  return (
    <div className={small ? "" : "mt-3"}>
      {!small && <p className="mx-auto max-w-[40ch] text-balance text-[17px] leading-snug text-ink/60">{held.told ? `Pocketpenny told them on ${a.label}.` : paste ? `It's copied. Paste it to them on ${a.label}.` : "They don't know yet. Send them the link."}</p>}
      <div className={`flex flex-wrap gap-2 ${small ? "" : "mt-4 justify-center"}`}>
        {a.write && !held.told && <a href={a.write(held.to.name, words)} target="_blank" rel="noreferrer" onClick={held.to.app === "telegram" || held.to.app === "email" ? undefined : () => { copy(); setPaste(true); }} className="btn" data-size="s" data-kind={small ? "soft" : undefined}><AppMark app={held.to.app} size={22} className="-ml-1" />{small && paste ? "Now paste it" : "Tell them"}</a>}
        <button type="button" onClick={copy} className="btn" data-size="s" data-kind="soft">{copied && !paste ? <><CheckIcon className="h-4 w-4" />Copied</> : <>{small ? <LinkIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}Copy link</>}</button>
      </div>
    </div>
  );
}
