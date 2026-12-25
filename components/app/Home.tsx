"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { carriedLine } from "@/lib/app/carried";
import { exampleOf } from "@/lib/app/draft";
import type { MoneyLine } from "@/lib/app/types";
import { Crew } from "./Crew";
import { PayBox, within, type PayBoxHandle } from "./PayBox";
import { useHere, useMine } from "./Provider";
import { HeldRow, MoneyRow } from "./Rows";
import { Tip } from "./Tip";

/* One page. What you have is in the sky, everybody you know stands on the box you
   pay from, and what happened is underneath. */
export default function Home() {
  const { view } = useHere();
  // somebody who is not in yet sees the same page, with nothing in it
  return view ? <Mine /> : (
    <div className="ledge home-ledge" inert>
      <Crew people={[]} onPick={() => {}} onNew={() => {}} />
      <div className="box flex h-[84px] items-center px-7 text-[20px] font-medium text-ink/40 sm:text-[24px]">Who are we paying?</div>
    </div>
  );
}
function Mine() {
  const { view, me, lit, light, next, payNext } = useMine();
  const box = useRef<PayBoxHandle>(null);
  const [picked, setPicked] = useState<string>();
  const money = view.lines.filter((l): l is MoneyLine => l.kind === "money" && l.status !== "held").slice(-6).reverse();

  useEffect(() => { if (next) { box.current?.pay(next === "new" ? undefined : next); payNext(null); } }, [next, payNext]);
  // what they began to type on the front page
  useEffect(() => { const said = carriedLine(); if (said) box.current?.type(said); }, []);
  // they paid, or were about to: the light has done its work
  const waiting = !!view.waiting;
  useEffect(() => { if ((waiting || picked) && lit === "pay") light(null); }, [waiting, picked, lit, light]);

  return (
    <>
      {lit && <button type="button" aria-label="Skip" className="dim deep" onClick={() => light(null)} />}
      <div className="ledge home-ledge">
        <Crew people={me.people} picked={picked} onPick={(p) => { light(null); box.current?.pay({ person: p }); }} onNew={() => { light(null); box.current?.pay(undefined); }} />
        <PayBox ref={box} onPicked={setPicked} lit={lit === "pay" ? <Tip side="below" onSkip={() => light(null)} more={<>Try <b className="text-white">{me.people.find((p) => !p.given)?.name.toLowerCase() ?? exampleOf(view.apps, me.name)} {within(5, view.balance)} for coffee</b></>}>Say who, and how much</Tip> : undefined} />
      </div>
      <main className={`mx-auto grid w-full max-w-[784px] gap-10 px-3 pb-24 pt-12 transition-opacity duration-200 ${lit === "pay" ? "opacity-0" : ""}`}>
        {view.held.length > 0 && (
          <section aria-labelledby="held">
            <h2 id="held" className="px-3 font-display text-[26px] font-semibold tracking-[-0.02em]">Waiting to be claimed</h2>
            <ul className="mt-2">{view.held.map((h) => <HeldRow key={h.id} held={h} />)}</ul>
          </section>
        )}
        {money.length > 0 && (
          <section aria-labelledby="lately">
            <div className="flex items-baseline justify-between px-3">
              <h2 id="lately" className="font-display text-[26px] font-semibold tracking-[-0.02em]">Lately</h2>
              <Link href="/app/history" className="quiet">All of it</Link>
            </div>
            <ul className="mt-2">{money.map((l) => <MoneyRow key={l.id} line={l} />)}</ul>
          </section>
        )}
      </main>
    </>
  );
}
