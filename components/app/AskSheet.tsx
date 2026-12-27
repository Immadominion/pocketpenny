"use client";

import { useEffect, useRef, useState } from "react";
import { Coin } from "@/components/coin/Coin";
import { shares } from "@/lib/app/ask";
import { centsOf, inDollars } from "@/lib/app/draft";
import type { Friend } from "@/lib/app/types";
import type { Look } from "@/lib/looks";
import { tagOf } from "@/lib/looks";
import { both, pennies } from "@/lib/money";
import { P, Sign } from "./Money";
import { typing, Worth } from "./Send";
import { useMine } from "./Provider";
import { Qr } from "./Qr";
import { Sheet } from "./Sheet";
import { useCopy, Why, Words } from "./Sheets";
import { Thing } from "./tags";
import { useTell } from "./useTell";
import { CheckIcon, CopyIcon, LinkIcon, ShareIcon } from "./icons";

export const payLink = (code: string) => `${window.location.origin}/pay#a=${code}`;

/** A link to be paid by: for a camera, or to send. */
export function LinkCard({ code, look, words }: { code: string; look: Look; words: string }) {
  const { done, copy } = useCopy(), link = payLink(code);
  const share = () => { if (!navigator.share) return copy(link); void navigator.share({ text: words, url: link }).catch(() => {}); };
  return (
    <div className="enter">
      <Qr text={link} look={look} className="mx-auto mt-5 aspect-square w-[min(260px,64vw)]" />
      <p className="mt-3 select-all rounded-[18px] bg-mist px-4 py-3 text-center text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{link.replace(/^https?:\/\//, "")}</p>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => copy(link)} className="btn min-w-0 flex-1" data-kind="soft">{done ? <><CheckIcon />Copied</> : <><CopyIcon />Copy</>}</button>
        <button type="button" onClick={share} className="btn min-w-0 flex-1"><ShareIcon />Share</button>
      </div>
    </div>
  );
}

/** The one that never changes. */
export function LinkSheet() {
  const { sheet, open: show, me, act } = useMine();
  const open = sheet === "link";
  const [code, setCode] = useState<string | null>(null), [why, setWhy] = useState<string | null>(null);
  useEffect(() => {
    if (!open || code) return;
    let gone = false;
    void act({ do: "my link" }, setWhy).then((a) => { if (!gone && a?.made) setCode(a.made); });
    return () => { gone = true; };
  }, [open, code, act]);
  return (
    <Sheet open={open} onClose={() => show(null)} title="Your link">
      <Words>Anybody who opens it can pay you. Put it anywhere.</Words>
      {code ? <LinkCard code={code} look={me.look} words={`Pay ${me.name} on Pocketpenny`} /> : <div className="grid h-[360px] place-items-center text-ink/40">{why ?? <span className="typing"><i /><i /><i /></span>}</div>}
    </Sheet>
  );
}

type Asked = { people: Friend[]; code?: undefined } | { code: string; people?: undefined };
/** One amount, and whoever is picked shares it. Nobody in particular gets a link. */
export function AskSheet() {
  const { sheet, open: show, me, act, asking } = useMine();
  const open = sheet === "ask", amount = useRef<HTMLInputElement>(null);
  const [much, setMuch] = useState(""), [note, setNote] = useState(""), [ids, setIds] = useState<string[]>([]), [anyone, setAnyone] = useState(false), [mine, setMine] = useState(false);
  const [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false), [asked, setAsked] = useState<Asked | null>(null);
  const alone = !me.people.length;
  useEffect(() => {
    if (!open) return;
    const { people = [], cents, note } = asking;
    setMuch(cents ? `${cents}` : ""); setNote(note ?? ""); setIds(people.map((p) => p.id)); setMine(false);
    setAnyone(alone); setWhy(null); setAsked(null);
    // the last answer was still on it when it opened, so the amount was not there yet to start in
    const t = window.setTimeout(() => amount.current?.focus({ preventScroll: true }), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const cents = centsOf(much), people = me.people.filter((p) => ids.includes(p.id)), split = shares(cents, people.length, mine);
  const each = split && new Set(split.theirs).size === 1 ? split.theirs[0] : 0;
  const names = people.length === 1 ? people[0].name : `${people.length} people`;
  const label = !cents ? "How much?" : anyone ? <>Make a link for <P cents={cents} /></> : !people.length ? "Pick who" : each ? <>Ask {names} for <P cents={each} />{people.length > 1 ? " each" : ""}</> : `Ask ${names}`;
  const go = async () => {
    if (!cents) return amount.current?.focus();
    if (!anyone && !split) return setWhy("That's too little to split.");
    setBusy(true); setWhy(null);
    const a = await act({ do: "ask", ...(note.trim() ? { note: note.trim() } : {}), ...(anyone ? { cents } : { of: people.map((p, i) => ({ person: p.id, cents: split!.theirs[i] })) }) }, setWhy);
    setBusy(false);
    if (a) setAsked(anyone ? { code: a.made! } : { people });
  };
  const pick = (id: string) => { setAnyone(false); setWhy(null); setIds((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id])); };
  const chip = "press winks flex h-12 items-center gap-2 rounded-full bg-mist pl-2 pr-4 text-[16px] font-bold aria-pressed:bg-night aria-pressed:text-white";
  const forWhat = note.trim() ? ` for ${note.trim()}` : "";
  return (
    <Sheet open={open} onClose={() => show(null)} title={asked ? (asked.code ? `${both(cents)}${forWhat}` : "Asked") : "Ask for money"}>
      {asked?.code ? (
        <><Words>Whoever opens it can pay you. It works for two weeks.</Words><LinkCard code={asked.code} look={me.look} words={`${me.name} asks for ${both(cents)}${forWhat}`} /></>
      ) : asked ? <Waiting people={asked.people!} onDone={() => show(null)} /> : (
        <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
          <label className="mt-3 flex items-baseline">
            {!much.startsWith("$") && <span className={`amount text-[72px] ${much ? "" : "opacity-25"}`}>{inDollars(much) ? "$" : <Sign />}</span>}
            <input ref={amount} inputMode="decimal" value={much} placeholder="0" aria-label="How many pennies altogether" maxLength={7} autoComplete="off" onChange={(e) => { const v = typing(e.target.value); if (v != null) { setMuch(v); setWhy(null); } }} className="amount h-[82px] min-w-0 flex-1 bg-transparent text-[72px] outline-none placeholder:text-ink/25" />
          </label>
          {split && !anyone && people.length + (mine ? 1 : 0) > 1 ? <p className="text-[16px] font-medium text-ink/60">{each ? `${both(each)} each${mine && split.mine !== each ? `, and ${pennies(split.mine)} from you` : ""}` : `About ${both(split.theirs[0])} each`}</p> : <Worth typed={much} className="text-[16px]" />}
          <label className="mt-3 flex items-center gap-3 border-t border-ink/10 pt-3">
            <Thing key={tagOf(note)} tag={tagOf(note)} size={30} className="enter" />
            <input value={note} maxLength={60} placeholder="What's it for?" aria-label="What it is for" autoComplete="off" onChange={(e) => setNote(e.target.value)} className="h-11 min-w-0 flex-1 bg-transparent text-[19px] font-medium outline-none placeholder:text-ink/40" />
          </label>
          <div role="group" aria-label="Who shares it" className="mt-3 flex flex-wrap gap-2">
            {me.people.map((p) => <button key={p.id} type="button" aria-pressed={ids.includes(p.id)} onClick={() => pick(p.id)} className={chip}><Coin look={p.look} size={32} />{p.name}</button>)}
            {!alone && <button type="button" aria-pressed={mine} onClick={() => { setAnyone(false); setMine(!mine); }} className={chip}><Coin look={me.look} size={32} />Me too</button>}
            <button type="button" aria-pressed={anyone} onClick={() => { setAnyone(!anyone || alone); setIds([]); setMine(false); setWhy(null); }} className={`${chip} !pl-3.5`}><LinkIcon />Anyone with a link</button>
          </div>
          <Why>{why}</Why>
          <button type="submit" disabled={busy || (cents > 0 && !anyone && !people.length)} className="btn w-full"><span className="truncate">{busy ? "One moment" : label}</span></button>
        </form>
      )}
    </Sheet>
  );
}

/** They have been asked. The best moment to offer to say when they pay. */
function Waiting({ people, onDone }: { people: Friend[]; onDone(): void }) {
  const { telling, busy, turn } = useTell(), them = people.length === 1 ? people[0].name : "They";
  return (
    <div className="enter">
      <Words>{them} will see it the next time {people.length === 1 ? "they open" : "they each open"} Pocketpenny.</Words>
      <div className="my-7 flex justify-center -space-x-4">{people.slice(0, 6).map((p) => <Coin key={p.id} look={p.look} size={76} wink />)}</div>
      <div className="grid gap-1">
        {telling === "off" ? <><button type="button" disabled={busy} onClick={() => void turn(true)} className="btn"><img src="/things/bell.webp" alt="" width={26} height={26} />Tell me when they pay</button><button type="button" onClick={onDone} className="quiet mx-auto px-4">Done</button></>
          : <button type="button" onClick={onDone} className="btn">Done</button>}
      </div>
    </div>
  );
}
