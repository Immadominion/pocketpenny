"use client";

import Link from "next/link";
import { useState } from "react";
import { Coin, PENNYWISE } from "@/components/coin/Coin";
import { Wall } from "@/components/sky/Wall";
import { shown } from "@/lib/handles";
import type { Guest } from "@/lib/app/types";
import { usd } from "@/lib/money";
import { SITE_NAME } from "@/lib/site";
import { ComeIn, LogIn, NotYou } from "./Enter";
import { startTour, useHere } from "./Provider";

/** The street outside: everybody is painted on the wall, and the way in hangs on it. Nothing of the app shows before they are in. */
export function Welcome({ guest }: { guest: Guest }) {
  const { light } = useHere(), [again, setAgain] = useState(false);
  const paid = guest.waiting.reduce((n, w) => n + w.cents, 0), can = !guest.closed && !guest.here && (guest.open || guest.invited || guest.waiting.length > 0);
  const said = guest.from ? `${guest.from} wants to pay you` : paid ? `${usd(paid)} is waiting for you` : "";
  const login = again ? undefined : guest.login;
  return (
    <main className="street">
      <Wall name="wide" tall="tall" first className="street-wall" />
      <Link href="/" className="slap font-display street-name winks press"><Coin look={PENNYWISE} size={30} />{SITE_NAME}</Link>
      <section aria-label="Come in" className="street-card">
        {login && can ? (
          <>
            <p className="slap font-display street-said enter">{said || "Make your card"}</p>
            <ComeIn at="app" onNot={() => setAgain(true)} onIn={() => { startTour(paid ? "pay" : "money"); light(paid ? "pay" : "money"); }} />
          </>
        ) : login ? (
          <div className="card enter grid justify-items-center gap-3 px-6 pb-4 pt-9 text-center text-ink">
            <p className="max-w-[16ch] text-balance font-display text-[34px] font-semibold leading-[1.04] tracking-[-0.02em]">{guest.soon ? "Just waking up" : guest.closed ? "Every seat is taken for now" : guest.spent ? "That invitation is used up" : "You need an invitation"}</p>
            <p className="max-w-[32ch] text-[17px] leading-snug text-ink/60">{guest.soon ? "Give it a moment." : guest.closed ? "Come back in a while." : "Ask a friend who is here for one. Or have them send you a dollar."}</p>
            {!guest.soon && <NotYou login={login} onNot={() => setAgain(true)} />}
          </div>
        ) : <LogIn at="app" title={said || (guest.here && guest.proved[0] ? `${shown(guest.proved[0])} lives here already` : undefined)} />}
      </section>
    </main>
  );
}
