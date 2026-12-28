"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppMark } from "@/components/app/AppMark";
import { ComeIn, Full, LogIn, Prove, isFull } from "@/components/app/Enter";
import { KeySheet } from "@/components/app/Key";
import { PinSheet } from "@/components/app/Pin";
import { Amount, P } from "@/components/app/Money";
import { PennywiseProvider, startTour, useHere } from "@/components/app/Provider";
import { usePlace } from "@/components/app/usePlace";
import { Coin, PENNYWISE } from "@/components/coin/Coin";
import { Sky } from "@/components/sky/Sky";
import { forget } from "@/lib/app/usePennywise";
import type { Claim as Waits } from "@/lib/app/types";
import { appOf, sameHandle, shown } from "@/lib/handles";
import { are, both, usdExact } from "@/lib/money";
import { SITE_NAME } from "@/lib/site";

/** Bitten all round, the way stamps are. */
const STAMP = `M0 0${"h2.4a2.6 2.6 0 0 0 5.2 0h2.4".repeat(6)}${"v2.4a2.6 2.6 0 0 0 0 5.2v2.4".repeat(7)}${"h-2.4a2.6 2.6 0 0 0-5.2 0h-2.4".repeat(6)}${"v-2.4a2.6 2.6 0 0 0 0-5.2v-2.4".repeat(7)}Z`;

export default function Claim() { return <PennywiseProvider><Envelope /></PennywiseProvider>; }

function Envelope() {
  const { view, guest, problem, act } = useHere(), router = useRouter();
  /** kept, because once it is theirs the server has nothing more to say about it */
  const [kept, setKept] = useState<Waits | null>(null), [mine, setMine] = useState(false);
  const now = view?.claim ?? guest?.claim, claim = kept ?? now;
  const place = usePlace(claim?.look.sky);
  useEffect(() => { if (now?.state === "waiting") setKept(now); }, [now]);

  const proved = !!claim && (guest?.proved ?? view?.me.handles ?? []).some((h) => sameHandle(h, claim.to));
  const landed = proved && !!view, gone = claim && now?.state === "gone" && !landed;
  useEffect(() => { if (landed) { setMine(true); forget(); } }, [landed]);
  // they came without the link, but we know who they are
  const other = guest?.waiting.length && !claim ? guest.waiting[0] : null;

  if (!place || (!view && !guest)) return <main className="app grid place-items-center">{problem ? <p className="text-[17px] font-medium text-ink/60">{problem}</p> : <Coin look={PENNYWISE} size={64} />}</main>;
  // they have shown who they are, and have no account to put it in yet
  const making = proved && !view && !guest!.here && !mine;
  /** their link says that this username is theirs. Links get passed on, so they say so too before it goes on their account */
  const offered = view?.offered, takes = !!offered && (!claim || sameHandle(offered, claim.to));
  const takeOn = <button type="button" className="btn enter" onClick={async () => { if (await act({ do: "take on" }) && !claim) { forget(); router.push("/app/you"); } }}>{claim ? <>Get my <P cents={claim.cents} /></> : "It's mine"}</button>;
  const shownOn = claim ?? (other && { ...other, to: guest!.proved[0], state: "waiting" as const });
  return (
    <div className="app">
      <Sky place={place} page className="scene !h-auto min-h-[100dvh]">
        <header className="nav"><a href="/" className="winks flex h-11 items-center gap-2.5 rounded-full font-display text-[22px] font-semibold tracking-[-0.02em]"><Coin look={PENNYWISE} size={36} />{SITE_NAME}</a></header>
        <main data-beside={making || undefined} className={`mx-auto flex w-full flex-1 flex-col items-center px-4 pb-[14vh] pt-[2vh] text-center ${making ? "max-w-[1080px] lg:flex-row lg:justify-between lg:gap-14 lg:pb-[8vh]" : "max-w-[560px]"}`}>
          {offered && !claim ? (
            <>
              <AppMark app={offered.app} size={92} className="mt-[8vh]" />
              <h1 className="mt-6 max-w-[16ch] text-balance break-words font-display text-[40px] font-semibold leading-[1] tracking-[-0.03em] sm:text-[56px]">Is {shown(offered)} yours?</h1>
              <p className="mb-8 mt-4 max-w-[34ch] text-balance text-[18px] leading-snug on-wall">Then money sent to it comes to your account, {view.me.name}. If not, just close this page.</p>
              {takeOn}
            </>
          ) : !shownOn || gone ? (
            <>
              <h1 className="mt-[8vh] max-w-[14ch] text-balance font-display text-[44px] font-semibold leading-[1] tracking-[-0.03em] sm:text-[60px]">{gone ? "This one is gone" : "Nothing is waiting here"}</h1>
              <p className="mt-4 max-w-[34ch] text-[18px] leading-snug on-wall">{gone ? "It was claimed, called back, or waited too long. Ask them to send it again." : "Open the whole link they sent you."}</p>
              <a href="/app" className="btn mt-8">Open {SITE_NAME}</a>
            </>
          ) : (
            <>
              <div className="flex w-full flex-col items-center">
              <h1 className="max-w-[16ch] text-balance font-display text-[40px] font-semibold leading-[1] tracking-[-0.03em] sm:text-[56px]">{landed || mine ? "It's yours" : `${shownOn.from} sent you money`}</h1>
              <p className="mt-3 min-h-[26px] text-[18px] on-wall">{landed || mine ? `${both(shownOn.cents)} ${are(shownOn.cents)} in your account.` : `For ${shown(shownOn.to)}${shownOn.to.app === "email" ? "" : ` on ${appOf(shownOn.to.app)!.label}`}, nobody else.`}</p>
              <div className={proved ? "pt-[34vw] sm:pt-[176px]" : "pt-10"}><div className="env winks" data-open={proved}>
                <span className="env-back" />
                <span className="env-letter flex flex-col items-center justify-start pt-[6%]">
                  <span className="sr-only">{both(shownOn.cents)}</span>
                  <Amount cents={shownOn.cents} className="text-[clamp(54px,14vw,84px)]" />
                  <span className="mt-1 max-w-[90%] truncate text-[17px] font-medium text-ink/60">{usdExact(shownOn.cents)} {shownOn.note ? `for ${shownOn.note}` : `from ${shownOn.from}`}</span>
                </span>
                <span className="env-front" /><span className="env-flap" />
                <span className="env-stamp"><svg aria-hidden viewBox="0 0 60 70" className="absolute inset-0"><path d={STAMP} fill="#fff" /></svg><AppMark app={shownOn.to.app} size={40} className="relative" /></span>
                <svg aria-hidden viewBox="0 0 104 44" fill="none" stroke="currentColor" strokeWidth="2" className="env-mark"><circle cx="24" cy="22" r="19" /><circle cx="24" cy="22" r="13" />{[8, 17, 26, 35].map((y) => <path key={y} d={`M46 ${y}q7-6 14 0t14 0 14 0 14 0`} />)}</svg>
                <span className="env-seal"><Coin look={shownOn.look} size={96} /></span>
              </div></div>
              </div>
              <div className={making ? "mt-9 w-full max-w-[440px] shrink-0 lg:mt-0" : "mt-9 w-full"}>
                {landed || mine ? <button type="button" className="btn enter" onClick={() => { startTour("pay"); router.push("/app"); }}>Go to your money</button>
                  : view && takes ? <div className="grid justify-items-center gap-3">{takeOn}<p className="max-w-[36ch] small-print">You&apos;re in as {view.me.name}. {shown(shownOn.to)} goes on this account, so only take it if it&apos;s yours.</p></div>
                  : view ? (
                    <div className="grid justify-items-center gap-3"><Prove apps={view.apps} only={shownOn.to} /><p className="small-print">You&apos;re in as {view.me.name}. It comes to this account.</p></div>
                  ) : !proved ? (
                    <div className="grid justify-items-center gap-3">
                      <Prove apps={guest!.apps} only={shownOn.to} />
                      <p className="small-print">{guest!.login ? `You logged in as ${shown(guest!.login)}. This one is for ${shown(shownOn.to)}.` : "That's how we know it's you."}</p>
                    </div>
                  ) : guest!.here ? <div className="grid justify-items-center"><LogIn title="You have an account. Log in to it." /></div>
                  : isFull(guest) && guest!.login ? <Full />
                  : <div className="enter grid justify-items-center gap-4 text-left" style={{ transitionDelay: "0.9s" }}>{guest!.login && <p className="text-center font-display text-[24px] font-semibold tracking-[-0.02em]">Last thing. Who&apos;s it going to?</p>}<ComeIn calm title="Now log in, so you can always get back to it" onIn={() => setMine(true)} /></div>}
              </div>
            </>
          )}
          {view && <><KeySheet /><PinSheet /></>}
          {problem && <p role="status" className="enter fixed inset-x-0 bottom-6 z-[70] mx-auto w-fit rounded-full bg-night px-5 py-3 text-[15px] font-medium text-white">{problem}</p>}
        </main>
      </Sky>
    </div>
  );
}
