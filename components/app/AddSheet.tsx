"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Someone } from "@/components/cast/Someone";
import { Ink } from "@/components/sky/Ink";
import type { MoneyLine } from "@/lib/app/types";
import { REAL } from "@/lib/mode";
import { are, both, eur, usd } from "@/lib/money";
import { P, RATE } from "./Money";
import { ApplePay, GooglePay, Mastercard, Visa } from "./PayMarks";
import { useMine } from "./Provider";
import { Qr } from "./Qr";
import { Sheet } from "./Sheet";
import { Why, Words, useCopy } from "./Sheets";
import { BankIcon, CaretLeftIcon, CheckIcon, CopyIcon, QrIcon } from "./icons";

/** What came in from outside since this opened. */
function useCame(open: boolean) {
  const { view } = useMine(), [since, setSince] = useState(Infinity);
  // only when it opens: what is on the screen then is what is old
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setSince(open ? view.lines.at(-1)?.id ?? 0 : Infinity), [open]);
  return view.lines.findLast((l): l is MoneyLine => l.kind === "money" && !!l.outside && l.id > since);
}
const isIn = (l: MoneyLine) => (l.eurCents != null ? `${eur(l.eurCents)} is in` : `${both(l.cents)} ${are(l.cents)} in`);

const SOON = [
  ["bank", "Bank transfer", <BankIcon key="b" className="h-7 w-7" />],
  ["card", "Card", <span key="c" className="flex items-center gap-1.5"><Visa className="h-9 w-9" /><Mastercard className="h-7 w-7" /></span>],
  ["apple", "Apple Pay", <ApplePay key="a" className="h-11 w-11" />],
  ["google", "Google Pay", <GooglePay key="g" className="h-11 w-11" />],
] as const satisfies readonly (readonly ["bank" | "card" | "apple" | "google", string, ReactNode])[];

/** Every way money comes in. One is there, and the rest are on their way: a tap says they want to hear. */
export function AddSheet() {
  const { sheet, open: show, view, me, act, setWatching } = useMine();
  const open = sheet === "add", onClose = () => show(null), came = useCame(open);
  const [crypto, setCrypto] = useState(false), [at, setAt] = useState<string | null>(null), [why, setWhy] = useState<string | null>(null);
  const { done, copy } = useCopy();
  useEffect(() => { if (open) { setCrypto(false); setWhy(null); } }, [open]);
  // one after the other, however fast they tap
  const [taps, setTaps] = useState<Record<string, boolean>>({}), last = useRef<Promise<unknown>>(Promise.resolve());
  const tell = (way: string, on: boolean) => {
    setTaps((t) => ({ ...t, [way]: on }));
    last.current = last.current.then(() => act({ do: "want", way, on })).then(() => setTaps(({ [way]: _, ...t }) => t));
  };
  const here = open && crypto;
  useEffect(() => {
    setWatching(here);
    if (!here) return;
    let gone = false;
    void act({ do: "add" }, setWhy).then((a) => { if (!gone && a?.add) setAt(a.add.address); });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here]);
  if (came) return <Sheet open={open} onClose={onClose} art="coin" title={isIn(came)}><Words>It&apos;s yours to spend.</Words><button type="button" className="btn mt-6 w-full" onClick={onClose}>Done</button></Sheet>;
  return (
    <Sheet open={open} onClose={onClose} title={crypto ? "Send crypto in" : "Add money"}>
      {!crypto ? (
        <>
          <button type="button" onClick={() => setCrypto(true)} className="way way-now press mt-5">
            <span className="way-mark"><QrIcon className="h-7 w-7" /></span>
            <span className="grid flex-1 gap-0.5"><b className="text-[19px]">Crypto</b><span className="text-[15px] leading-snug text-white/75">From your wallet. About a minute.</span></span>
          </button>
          <h3 className="mb-2.5 mt-6 text-[15px] font-bold text-ink/50">Coming soon</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {SOON.map(([way, label, mark]) => {
              const on = taps[way] ?? me.wants.includes(way);
              return (
                <button key={way} type="button" aria-pressed={on} onClick={() => tell(way, !on)} className="way way-soon press">
                  <span className="flex h-9 items-center">{mark}</span>
                  <b className="text-[16px]">{label}</b>
                  <span className="flex items-center gap-1 text-[14px] font-medium text-ink/60">{on ? <><CheckIcon className="h-3.5 w-3.5" />We&apos;ll tell you</> : "Tell me when"}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <Words>{REAL ? <>USDC or XLM, on Stellar only. From any other network it&apos;s lost, so try a dollar first.</> : <>This is practice, so never send money of your own here. Free test dollars are at faucet.circle.com: pick USDC and Stellar Testnet.</>}</Words>
          <div className="mt-5 grid gap-4 rounded-[26px] bg-mist p-4 sm:grid-cols-[148px_1fr] sm:items-center">
            <span className="mx-auto grid h-[148px] w-[148px] place-items-center overflow-hidden rounded-[18px] bg-white">{at ? <Qr text={at} look={me.look} className="enter h-full w-full" /> : <span className="typing text-ink/40"><i /><i /><i /></span>}</span>
            <p className="min-h-[46px] select-all text-center font-mono text-[14px] font-medium leading-relaxed [word-break:break-all] sm:text-left">{at}</p>
          </div>
          {why ? <Why>{why}</Why> : <p className="py-3.5 text-[15px] font-medium leading-snug text-ink/60">It shows up here in about a minute.</p>}
          <div className="flex gap-2.5">
            <button type="button" aria-label="Back" className="btn !px-0 w-[54px] shrink-0" data-kind="soft" onClick={() => setCrypto(false)}><CaretLeftIcon /></button>
            <button type="button" className="btn flex-1" disabled={!at} onClick={() => copy(at!)}>{done ? "Copied" : <><CopyIcon />Copy address</>}</button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Money of another kind is here, and only pennies can be spent. They see what they get, and say when. */
export function SwapSheet() {
  const { sheet, open: show, view, me, act, setWatching } = useMine();
  const open = sheet === "swap", came = useCame(open), onClose = () => show(null);
  // what it was stays on the screen once it is gone
  const [last, setLast] = useState(view.swap), [step, setStep] = useState<"look" | "going" | "gone">("look"), [why, setWhy] = useState<string | null>(null);
  useEffect(() => { if (view.swap && step === "look") setLast(view.swap); }, [view.swap, step]);
  useEffect(() => { setWatching(open); if (open) { setStep("look"); setWhy(null); } }, [open, setWatching]);
  if (!last) return null;
  const go = async () => { setWhy(null); setStep("going"); setStep((await act({ do: "swap", cents: last.cents }, setWhy)) ? "gone" : "look"); };
  const each = last.cents / 100 / Number(last.much.replaceAll(",", ""));
  return (
    <Sheet open={open} onClose={onClose} title={came ? isIn(came) : step === "gone" ? "Swapped" : `${last.much} XLM came in`}>
      <Words>{came ? "It's yours to spend." : step === "gone" ? "Your pennies land in a few seconds." : "You pay in pennies here, so swap it first."}</Words>
      <div className="swap mt-5" data-going={step === "going"}>
        <Ink name="hills" className="wall swap-wall" />
        <span className="swap-coin">{last.much} XLM</span>
        <Someone look={me.look} act={step === "going" ? "run" : step === "gone" ? "cheer" : "stand"} mouth={step === "look" ? "smile" : "grin"} size={118} className="swap-who" />
        <span className="swap-coin" data-got><P cents={came?.cents ?? last.cents} /></span>
      </div>
      {why ? <Why>{why}</Why> : <p className="py-3.5 text-[15px] font-medium tabular-nums text-ink/60">{step === "look" ? `1 XLM is $${each.toFixed(each < 1 ? 4 : 2)} right now, and ${RATE}` : ""}&nbsp;</p>}
      {step === "gone" ? <button type="button" className="btn w-full" onClick={onClose}>Done</button>
        : <button type="button" className="btn w-full" disabled={step === "going" || !view.swap} onClick={() => void go()}>{step === "going" ? <><span className="typing" aria-hidden><i /><i /><i /></span>Swapping</> : `Swap for ${both(last.cents)}`}</button>}
    </Sheet>
  );
}
