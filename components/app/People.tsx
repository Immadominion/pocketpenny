"use client";

import { useState } from "react";
import type { Friend, Held, MoneyLine } from "@/lib/app/types";
import { when } from "@/lib/app/when";
import { appOf, inWords, sameHandle, shown } from "@/lib/handles";
import { both } from "@/lib/money";
import { P } from "./Money";
import { AppMark } from "./AppMark";
import { CardTop } from "./Card";
import { ShareClaim } from "./ShareClaim";
import { PageName } from "./PageName";
import { useHere, useMine } from "./Provider";
import { ArrowRightIcon, XIcon } from "./icons";

export default function People() { return useHere().view ? <Everybody /> : null; }
function Everybody() {
  const { me, view, payNext, open } = useMine();
  const money = view.lines.filter((l): l is MoneyLine => l.kind === "money" && l.status !== "failed" && l.status !== "back");
  // whoever was paid by a username and has not come for it yet
  const soon = view.held.filter((h, i, all) => all.findIndex((x) => sameHandle(x.to, h.to)) === i);
  if (!me.people.length && !soon.length) return (
    <main className="mx-auto grid max-w-[520px] justify-items-center gap-3 px-5 py-16 text-center">
      <h1 className="sr-only">People</h1>
      <img src="/things/envelope.webp" alt="" width={104} height={104} />
      <h2 className="font-display text-[34px] font-semibold leading-tight tracking-[-0.02em]">Nobody here yet</h2>
      <p className="max-w-[30ch] text-[18px] leading-snug text-ink/60">Pay someone by their username. They show up here once they claim it.</p>
      <button type="button" onClick={() => payNext({})} className="btn mt-3">Pay a username</button>
      <button type="button" onClick={() => open("invite")} className="quiet">Or just bring them in</button>
    </main>
  );
  return (
    <main className="mx-auto grid w-full max-w-[1180px] gap-x-5 gap-y-6 px-5 pb-24 pt-6 sm:grid-cols-2 sm:pt-10 lg:grid-cols-3">
      <PageName className="col-span-full px-1">People</PageName>
      {me.people.map((p) => <PersonCard key={p.id} person={p} lines={money.filter((l) => l.person === p.id)} />)}
      {soon.map((h) => <SoonCard key={h.id} held={h} all={view.held.filter((x) => sameHandle(x.to, h.to))} />)}
      <section className="flex min-h-[260px] flex-col items-start justify-center gap-4 px-7 py-8">
        <img src="/things/envelope.webp" alt="" width={72} height={72} />
        <div>
          <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.02em]">Somebody new</h2>
          <p className="mt-1.5 max-w-[30ch] text-[16px] leading-snug text-ink/60">Their username is enough. They don&apos;t need Pocketpenny yet.</p>
        </div>
        <button type="button" onClick={() => payNext({})} className="btn">Pay a username</button>
        <button type="button" onClick={() => open("invite")} className="quiet">Or just bring them in</button>
      </section>
    </main>
  );
}
/** Not here yet, so there is an envelope where their coin will be. */
function SoonCard({ held, all }: { held: Held; all: Held[] }) {
  const { payNext } = useMine();
  return (
    <article className="flex flex-col rounded-[34px] border-2 border-dashed border-ink/15 px-7 pb-5 pt-7">
      <span className="relative w-fit"><img src="/things/envelope.webp" alt="" width={92} height={92} /><AppMark app={held.to.app} size={38} className="absolute -bottom-1 -right-2" /></span>
      <h2 className="mt-5 truncate font-display text-[28px] font-semibold leading-[34px] tracking-[-0.02em]">{shown(held.to)}</h2>
      <p className="mb-5 mt-1 text-[16px] leading-snug text-ink/60">{both(all.reduce((n, h) => n + h.cents, 0))} waiting{held.to.app === "email" ? "" : ` for them on ${appOf(held.to.app)!.label}`}.</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3"><ShareClaim held={held} small /><button type="button" onClick={() => payNext({ who: { handle: held.to } })} className="quiet">Pay again<ArrowRightIcon className="h-4 w-4" /></button></div>
    </article>
  );
}
function PersonCard({ person, lines }: { person: Friend; lines: MoneyLine[] }) {
  const { payNext, askNext, act } = useMine();
  const [sure, setSure] = useState(false);
  const sum = (dir: "in" | "out") => lines.filter((l) => l.dir === dir).reduce((n, l) => n + l.cents, 0);
  return (
    <article className="card flex flex-col pb-5">
      <CardTop look={person.look}>
        <button type="button" aria-label={sure ? `Yes, remove ${person.name}` : `Remove ${person.name}`} onBlur={() => setSure(false)} onClick={() => (sure ? void act({ do: "remove", id: person.id }) : setSure(true))} className={`press absolute right-2.5 top-2.5 flex h-11 items-center justify-center rounded-full text-[15px] font-bold ${sure ? "bg-[#B3372B] px-4 text-white" : "w-11 bg-white/60 text-night/70 hover:bg-white"}`}>{sure ? "Remove" : <XIcon className="h-4 w-4" />}</button>
      </CardTop>
      <div className="flex flex-1 flex-col px-7">
        <h2 className="mt-3 truncate pl-[122px] font-display text-[28px] font-semibold leading-[44px] tracking-[-0.02em]">{person.name}</h2>
        {person.given && <p className="mt-4 text-[16px] leading-snug text-ink/60">That&apos;s what they call themselves.</p>}
        {person.handle && <p className="mt-4 flex items-center gap-2 text-[16px] text-ink/60"><AppMark app={person.handle.app} size={22} /><span className="truncate">{inWords(person.handle)}</span></p>}
        <dl className="mt-auto grid pt-5 grid-cols-3">
          {[["You sent", <P key="o" cents={sum("out")} />], ["They sent", <P key="i" cents={sum("in")} />], ["Last", when(lines.at(-1)?.at).replace(/ ago$/, "") || "Never"]].map(([k, v]) => <div key={`${k}`}><dd className="truncate pr-2 text-[18px] font-bold tabular-nums tracking-[-0.01em]">{v}</dd><dt className="text-[14px] text-ink/60">{k}</dt></div>)}
        </dl>
        <div className="mt-6 flex gap-2"><button type="button" onClick={() => payNext({ who: { person } })} className="btn min-w-0 flex-1"><span className="truncate">Pay {person.name}</span></button><button type="button" onClick={() => askNext({ people: [person] })} className="btn" data-kind="soft">Ask</button></div>
      </div>
    </article>
  );
}
