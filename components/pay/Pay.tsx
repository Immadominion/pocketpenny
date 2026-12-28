"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ComeIn, Full, LogIn, isFull } from "@/components/app/Enter";
import { KeySheet } from "@/components/app/Key";
import { Amount, P, RATE } from "@/components/app/Money";
import { PennywiseProvider, startTour, useHere } from "@/components/app/Provider";
import { Thing } from "@/components/app/tags";
import { usePlace } from "@/components/app/usePlace";
import { Coin, PENNYWISE } from "@/components/coin/Coin";
import { Sky } from "@/components/sky/Sky";
import { forgetAsk, keepAsk, payAsk } from "@/lib/app/usePennywise";
import { tagOf } from "@/lib/looks";
import { usdExact } from "@/lib/money";
import { SITE_NAME } from "@/lib/site";

export default function Pay() { return <PennywiseProvider><Slip /></PennywiseProvider>; }

/** What somebody's link asks for, on a slip of paper with their head on it. */
function Slip() {
  const { view, guest, problem, act } = useHere(), router = useRouter();
  const [wants, setWants] = useState(false), [making, setMaking] = useState(false), off = useRef(false);
  const said = view?.asked ?? guest?.asked, ask = said && !said.spent ? said : null;
  const place = usePlace(ask?.look.sky);
  // it is still there after they have made a card, or put money in
  useEffect(keepAsk, []);

  // they said they would pay, and now they are in. The box on the front page takes it from here
  useEffect(() => {
    if (!wants || !view || !ask || off.current) return;
    off.current = true;
    const on = () => { payAsk.set(); if (!view.balance) startTour("money"); router.push("/app"); };
    if (ask.person) return on();
    void act({ do: "meet" }).then((a) => { if (a) on(); else { off.current = false; setWants(false); } });
  }, [wants, view, ask, act, router]);

  if (!place || (!view && !guest)) return <main className="app grid place-items-center">{problem ? <p className="text-[17px] font-medium text-ink/60">{problem}</p> : <Coin look={PENNYWISE} size={64} />}</main>;
  const can = !!guest && !guest.closed && (guest.invited || guest.open || guest.waiting.length > 0), card = making && !view;
  const home = <button type="button" className="btn mt-8" onClick={() => { forgetAsk(); router.push("/app"); }}>Open {SITE_NAME}</button>;
  return (
    <div className="app">
      <Sky place={place} page className="scene !h-auto min-h-[100dvh]">
        <header className="nav"><a href="/" className="winks flex h-11 items-center gap-2.5 rounded-full font-display text-[22px] font-semibold tracking-[-0.02em]"><Coin look={PENNYWISE} size={36} />{SITE_NAME}</a></header>
        <main data-beside={card || undefined} className={`mx-auto flex w-full flex-1 flex-col items-center px-4 pb-[12vh] pt-[2vh] text-center ${card ? "max-w-[960px] lg:flex-row lg:justify-between lg:gap-14" : "max-w-[560px]"}`}>
          {!ask ? (
            <>
              <h1 className="mt-[8vh] max-w-[14ch] text-balance font-display text-[44px] font-semibold leading-[1] tracking-[-0.03em] sm:text-[60px]">This link has run out</h1>
              <p className="mt-4 max-w-[34ch] text-[18px] leading-snug on-wall">Ask them for a new one.</p>
              {home}
            </>
          ) : (
            <>
              <div className="winks relative mt-[92px]">
                <span className="slip-from"><Coin look={ask.look} size={132} /></span>
                <div className="slip">
                  <h1 className="text-balance break-words font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.02em]">{ask.mine ? "This is your link" : ask.cents ? `${ask.from} asks for` : `Pay ${ask.from}`}</h1>
                  {ask.cents ? <><Amount cents={ask.cents} className="mt-4 block text-[84px]" /><p className="mt-2 text-[16px] font-medium tabular-nums text-ink/60">{usdExact(ask.cents)}. {RATE}</p></> : <p className="mx-auto mt-2 max-w-[24ch] text-[17px] leading-snug text-ink/60">{ask.mine ? "Send it to anybody, and they can pay you." : "As much as you like."}</p>}
                  {ask.note && <p className="mt-4 flex items-center justify-center gap-2.5 text-[18px] font-medium"><Thing tag={tagOf(ask.note)} size={30} /><span className="min-w-0 break-words">{ask.note}</span></p>}
                  {!ask.mine && !ask.person && <p className="mt-5 border-t border-dashed border-ink/20 pt-4 text-[15px] leading-snug text-ink/60">That&apos;s what they call themselves. Only pay if you know them.</p>}
                </div>
              </div>
              {ask.mine ? home : card ? (
                <div className="enter mt-9 w-full max-w-[440px] shrink-0 text-left lg:mt-0">{can ? <ComeIn at="app" title={`Log in to pay ${ask.from}`} leave={payAsk.set} onIn={() => {}} /> : isFull(guest) ? <Full at="app" leave={payAsk.set} /> : <LogIn at="app" leave={payAsk.set} />}</div>
              ) : (
                <div className="mt-8 grid justify-items-center gap-1">
                  {ask.paid && <p className="mb-3 text-[18px] font-bold">You paid this already.</p>}
                  {view || !guest!.soon ? <button type="button" disabled={wants && !!view} onClick={() => { setWants(true); if (!view) setMaking(true); }} className="btn min-w-[220px]" data-kind={ask.paid ? "soft" : undefined}>{ask.paid ? "Pay it again" : ask.cents ? <>Pay <P cents={ask.cents} /></> : `Pay ${ask.from}`}</button>
                    : <p className="mb-3 text-[18px] leading-snug">Just waking up.</p>}
                </div>
              )}
            </>
          )}
          {view && <KeySheet />}
          {problem && <p role="status" className="enter fixed inset-x-0 bottom-6 z-[70] mx-auto w-fit max-w-[calc(100vw-32px)] rounded-full bg-night px-5 py-3 text-[15px] font-medium text-white">{problem}</p>}
        </main>
      </Sky>
    </div>
  );
}
