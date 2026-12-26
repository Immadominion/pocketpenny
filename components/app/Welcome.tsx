"use client";

import { useState } from "react";
import { shown } from "@/lib/handles";
import type { Guest } from "@/lib/app/types";
import { usd } from "@/lib/money";
import { ComeIn, LogIn, NotYou } from "./Enter";
import { startTour, useHere } from "./Provider";
import { Tip } from "./Tip";

/** The page itself, dimmed, and the one thing to do first. */
export function Welcome({ guest }: { guest: Guest }) {
  const { light } = useHere(), [again, setAgain] = useState(false);
  const paid = guest.waiting.reduce((n, w) => n + w.cents, 0), can = !guest.closed && !guest.here && (guest.open || guest.invited || guest.waiting.length > 0);
  const said = guest.from ? `${guest.from} wants to pay you` : paid ? `${usd(paid)} is waiting for you` : "";
  const login = again ? undefined : guest.login;
  return (
    <>
      <div className="dim" />
      <section aria-label="Come in" className="lit absolute inset-x-0 top-[72px] mx-auto w-full max-w-[440px] px-3 pb-16 text-white sm:px-0">
        {login && can ? (
            <>
              <p className="enter mb-5 px-4 text-center font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.02em] xl:hidden">{said || "Make your card"}</p>
              <div className="relative">
                <ComeIn at="app" onNot={() => setAgain(true)} onIn={() => { startTour(paid ? "pay" : "money"); light(paid ? "pay" : "money"); }} />
                <Tip side="right" more={<>It&apos;s how friends know you.<br />A name, a coin, a sky.</>} className="!hidden w-[290px] xl:!flex">{said || "Make your card"}</Tip>
              </div>
            </>
          ) : login ? (
            <div className="card enter mt-[4vh] grid justify-items-center gap-3 px-6 pb-4 pt-9 text-center text-ink">
              <p className="max-w-[16ch] text-balance font-display text-[34px] font-semibold leading-[1.04] tracking-[-0.02em]">{guest.soon ? "Just waking up" : guest.closed ? "Every seat is taken for now" : guest.spent ? "That invitation is used up" : "You need an invitation"}</p>
              <p className="max-w-[32ch] text-[17px] leading-snug text-ink/60">{guest.soon ? "Give it a moment." : guest.closed ? "Come back in a while." : "Ask a friend who is here for one. Or have them send you a dollar."}</p>
              {!guest.soon && <NotYou login={login} onNot={() => setAgain(true)} />}
            </div>
          ) : <div className="pt-[4vh]"><LogIn at="app" title={said || (guest.here && guest.proved[0] ? `${shown(guest.proved[0])} lives here already` : undefined)} /></div>}
      </section>
    </>
  );
}
