"use client";

import { appOf, shown } from "@/lib/handles";
import type { Guest } from "@/lib/app/types";
import { usd } from "@/lib/money";
import { MakeCard, Prove, useSignIn } from "./Enter";
import { startTour, useHere } from "./Provider";
import { Tip } from "./Tip";

/** The page itself, dimmed, and the one thing to do first. */
export function Welcome({ guest }: { guest: Guest }) {
  const { light } = useHere();
  const { busy, signIn } = useSignIn();
  const paid = guest.waiting?.reduce((n, w) => n + w.cents, 0) ?? 0, can = !guest.closed && !guest.here && (guest.open || guest.invited || !!guest.proved);
  const said = guest.from ? `${guest.from} wants to pay you` : paid ? `${usd(paid)} is waiting for you` : "Make your card";
  return (
    <>
      <div className="dim" />
      <section aria-label="Come in" className="lit absolute inset-x-0 top-[72px] mx-auto w-full max-w-[440px] px-3 pb-16 sm:px-0">
        {can ? (
          <>
            <p className="enter mb-5 px-4 text-center font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.02em] text-white xl:hidden">{said}</p>
            <div className="relative">
              <MakeCard onIn={() => { startTour(paid ? "pay" : "money"); light(paid ? "pay" : "money"); }} />
              <Tip side="right" more={<>It&apos;s how friends know you.<br />A name, a coin, a sky.</>} className="!hidden w-[290px] xl:!flex">{said}</Tip>
            </div>
          </>
        ) : (
          <div className="enter grid justify-items-center gap-6 pt-[12vh] text-center text-white">
            <p className="max-w-[16ch] text-balance font-display text-[38px] font-semibold leading-[1.04] tracking-[-0.02em]">
              {guest.soon ? "Just waking up" : guest.closed ? "Every seat is taken for now" : guest.here ? `${guest.proved ? shown(guest.proved) : "You"} already live${guest.proved ? "s" : ""} here` : guest.spent ? "That invitation is used up" : "Did somebody pay you?"}
            </p>
            {!guest.closed && !guest.here && guest.apps.length > 0 && (
              <>
                <p className="-mt-3 max-w-[34ch] text-[17px] leading-snug text-white/75">Sign in with the username they sent it to{guest.apps.length === 1 ? ` on ${appOf(guest.apps[0])!.label}` : ""}.</p>
                <Prove apps={guest.apps} />
              </>
            )}
            {(guest.closed || guest.here) && !guest.soon && <button type="button" disabled={busy} onClick={signIn} className="btn" data-kind="soft">{busy ? "Waiting" : "Unlock it"}</button>}
          </div>
        )}
      </section>
    </>
  );
}
