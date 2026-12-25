"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Coin, PENNYWISE } from "@/components/coin/Coin";
import { Sky } from "@/components/sky/Sky";
import { SITE_NAME } from "@/lib/site";
import { useSignIn } from "./Enter";
import { HomeSky } from "./HomeSky";
import { PennywiseProvider, useHere } from "./Provider";
import { Sheets } from "./Sheets";
import { usePlace } from "./usePlace";
import { Welcome } from "./Welcome";
import { ClockIcon, HouseIcon, UsersIcon } from "./icons";

const PLACES = [["/app", "Home", HouseIcon], ["/app/people", "People", UsersIcon], ["/app/history", "History", ClockIcon]] as const;

export function Frame({ children }: { children: ReactNode }) {
  return <PennywiseProvider><Inside>{children}</Inside></PennywiseProvider>;
}
/** One sky, one bar, and whichever page is under them. */
function Inside({ children }: { children: ReactNode }) {
  const { view, guest, problem, setProblem, act } = useHere();
  const path = usePathname(), place = usePlace(view?.me.look.sky), home = path === "/app";
  const { busy, signIn } = useSignIn();
  // what went wrong stays long enough to read, and no longer
  useEffect(() => { if (!problem || problem === "No connection.") return; const t = window.setTimeout(() => setProblem(null), 6_000); return () => clearTimeout(t); }, [problem, setProblem]);
  const me = view?.me;
  if (!place || (!view && !guest)) return <main className="app grid place-items-center"><h1 className="sr-only">{SITE_NAME}</h1>{problem ? <p className="text-[17px] font-medium text-ink/60">{problem}</p> : <Coin look={PENNYWISE} size={64} className="enter" />}</main>;
  return (
    <div className="app">
      <Sky place={place} low={!home && !guest} className="scene">
        <nav aria-label="Main" className="nav" data-lit={guest ? true : undefined}>
          <Link href={guest ? "/" : "/app"} aria-label={SITE_NAME} className="winks flex h-11 items-center gap-2.5 rounded-full pr-2 font-display text-[22px] font-semibold tracking-[-0.02em]"><Coin look={PENNYWISE} size={36} /><span className="hidden sm:inline">{SITE_NAME}</span></Link>
          {me ? (
            <>
              <div className="nav-links">
                {PLACES.map(([href, label, Icon]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className="nav-link"><Icon className="h-[22px] w-[22px] sm:h-5 sm:w-5" />{label}</Link>)}
              </div>
              <Link href="/app/you" aria-label="You" aria-current={path === "/app/you" ? "page" : undefined} className="winks press flex h-11 items-center gap-2.5 rounded-full pl-2 text-[16px] font-bold"><span className="hidden sm:inline">{me.name}</span><Coin look={me.look} size={40} /></Link>
            </>
          ) : guest && !guest.here && !guest.closed && <button type="button" disabled={busy} onClick={signIn} className="lit btn" data-size="s" data-kind="soft">{busy ? "Waiting" : "I have an account"}</button>}
        </nav>
        {home || guest ? <HomeSky /> : <Title path={path} />}
      </Sky>
      {me && !me.name ? <AskName act={act} /> : children}
      {guest && <Welcome guest={guest} />}
      {me && <Sheets />}
      {problem && <p role="status" className="enter fixed inset-x-0 bottom-[104px] z-[70] mx-auto w-fit max-w-[calc(100vw-32px)] rounded-full bg-night px-5 py-3 text-center text-[15px] font-medium text-white shadow-[0_12px_30px_-10px_rgb(10_10_10/0.6)] sm:bottom-8">{problem}</p>}
    </div>
  );
}

/** what each page is called, and as wide as it is */
const TITLES: Record<string, [string, string]> = { "/app/people": ["People", "max-w-[1100px] px-5"], "/app/history": ["History", "max-w-[784px] px-6"], "/app/you": ["You", "max-w-[1000px] px-5"] };
function Title({ path }: { path: string }) {
  const { view } = useHere();
  const crowd = path === "/app/you" ? [] : (view?.me.people ?? []).slice(0, 7);
  const [title, wide] = TITLES[path] ?? ["", ""];
  return (
    <div className={`mx-auto flex w-full flex-1 items-end justify-between ${wide}`}>
      <h1 className="pb-6 font-display text-[52px] font-semibold leading-none tracking-[-0.03em] sm:text-[72px]">{title}</h1>
      <span aria-hidden className="hidden items-end gap-3 sm:flex">{crowd.map((p) => <Coin key={p.id} look={p.look} size={54} />)}</span>
    </div>
  );
}

/** Somebody whose passkey we knew and whose name we did not. */
function AskName({ act }: { act: ReturnType<typeof useHere>["act"] }) {
  const [name, setName] = useState(""), [why, setWhy] = useState<string | null>(null);
  return (
    <form onSubmit={(e) => { e.preventDefault(); void act({ do: "name", name }, undefined, setWhy); }} className="mx-auto grid w-full max-w-[420px] gap-3 px-5 py-12">
      <h2 className="font-display text-[30px] font-semibold tracking-[-0.02em]">What do friends call you?</h2>
      <input autoFocus className="field" aria-label="Your name" placeholder="Your name" maxLength={20} value={name} onChange={(e) => { setName(e.target.value); setWhy(null); }} />
      <p role="alert" className="text-[15px] font-medium text-[#B3372B]">{why}</p>
      <button type="submit" disabled={!name.trim()} className="btn">Save it</button>
    </form>
  );
}
