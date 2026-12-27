"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Coin } from "@/components/coin/Coin";
import type { MoneyLine } from "@/lib/app/types";
import { forgetAsk } from "@/lib/app/usePennywise";
import { APPS, sameHandle, shown } from "@/lib/handles";
import { are, both, usd } from "@/lib/money";
import { AppMark } from "./AppMark";
import { lostWords, pinWords } from "./Key";
import { useMine } from "./Provider";
import { useLink } from "./Rows";
import { CaretRightIcon, FingerprintIcon, LockIcon, XIcon } from "./icons";

type Item = { key: string; art: ReactNode; title: string; words: string; does: ReactNode; /** put it away */ off?(): void };
const Round = ({ children }: { children: ReactNode }) => <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-mist text-ink/70">{children}</span>;
const Do = ({ children, onClick }: { children: string; onClick(): void }) => <button type="button" onClick={onClick} className="btn shrink-0" data-size="s">{children}</button>;
const Go = ({ children, href }: { children: string; href: string }) => <Link href={href} className="btn shrink-0" data-size="s" data-kind="soft">{children}</Link>;

/** What wants something of them, one thing at a time, and the most pressing one first. */
export function News({ className = "" }: { className?: string }) {
  const { view, me, act, payNext, see, refresh } = useMine(), { link, pay } = useLink();
  const [at, setAt] = useState(0), items: Item[] = [];

  if (me.pin === "off") items.push({ key: "pin", art: <Round><LockIcon className="h-5 w-5" /></Round>, ...pinWords, does: <Do onClick={() => void act({ do: "new pin" })}>New PIN</Do> });
  if (me.lost) { const { title, words, press } = lostWords(me.lost, view.dailyLimit); items.push({ key: "lost", art: <Round><FingerprintIcon className="h-5 w-5" /></Round>, title, words, does: <Do onClick={() => void act({ do: "not lost" })}>{press}</Do> }); }
  if (link) items.push({
    key: "link", art: <Coin look={link.look} size={44} />, title: link.cents ? `${link.from} asks for ${both(link.cents)}` : `Pay ${link.from}`, words: link.note ? `For ${link.note}` : "You opened their link",
    does: <Do onClick={() => void pay()}>Pay</Do>, off: () => { forgetAsk(); void refresh(); },
  });
  for (const a of view.asks) {
    const person = me.people.find((p) => p.id === a.person);
    if (person) items.push({ key: a.id, art: <Coin look={a.look} size={44} />, title: `${a.name} asks for ${both(a.cents)}`, words: a.note ? `For ${a.note}` : "", does: <Do onClick={() => payNext({ who: { person }, cents: a.cents, note: a.note, ask: a.id })}>Pay</Do>, off: () => void act({ do: "ask off", id: a.id }) });
  }
  for (const r of view.repeats) if (r.why) items.push({ key: r.id, art: <Coin look={r.look} size={44} />, title: `${both(r.cents)} to ${r.name} didn't go`, words: r.why, does: <Go href="/app/history">See</Go> });
  if (view.savings.every?.why) items.push({ key: "saves", art: <img src="/things/calendar.webp" alt="" width={44} height={44} />, title: `Didn't save ${both(view.savings.every.cents)}`, words: view.savings.every.why, does: <Go href="/app/savings">See</Go> });
  if (me.unpaid) items.push({ key: "unpaid", art: <AppMark app="x" size={42} />, title: "Your post paid nobody", words: me.unpaid, does: <Do onClick={() => void act({ do: "saw why" })}>Got it</Do> });
  for (const h of view.held) {
    const line = h.told ? undefined : view.lines.find((l): l is MoneyLine => l.kind === "money" && l.status === "held" && !!l.to && sameHandle(l.to, h.to) && l.cents === h.cents);
    if (line) items.push({ key: h.id, art: <AppMark app={h.to.app} size={42} />, title: `${both(h.cents)} ${are(h.cents)} waiting for ${shown(h.to)}`, words: "They don't know yet", does: <Do onClick={() => see(line.id)}>Tell them</Do> });
  }
  if (view.x && me.newPosts) items.push({ key: "posts", art: <AppMark app="x" size={42} />, title: "You can pay with a post", words: `Up to ${usd(me.postsUpTo)} a day`, does: <Go href="/app/you#posts">See how</Go>, off: () => void act({ do: "saw posts" }) });
  const some = APPS.filter((a) => view.apps.includes(a.id)).slice(0, 2);
  if (!me.handles.length && some.length) items.push({ key: "connect", art: <span className="flex shrink-0">{some.map((a, n) => <AppMark key={a.id} app={a.id} size={34} className={n ? "-ml-3" : ""} />)}</span>, title: "Get paid by username", words: "Connect your accounts", does: <Go href="/app/you#connect">Connect</Go> });

  if (!items.length) return null;
  const now = Math.min(at, items.length - 1), it = items[now];
  return (
    <section aria-label="For you" className={`card news ${className}`}>
      <div key={it.key} className="enter flex min-w-0 flex-1 items-center gap-3.5">
        {it.art}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[16px] font-bold leading-snug tracking-[-0.01em]">{it.title}</span>
          {it.words && <span className="line-clamp-3 text-pretty text-[14px] leading-snug text-ink/60">{it.words}</span>}
        </span>
        {it.does}
        {it.off && <button type="button" aria-label="Not now" onClick={it.off} className="press -mx-2 grid h-11 w-9 shrink-0 place-items-center text-ink/40 hover:text-ink"><XIcon className="h-3.5 w-3.5" /></button>}
      </div>
      {items.length > 1 && <button type="button" aria-label={`Next, ${now + 1} of ${items.length}`} onClick={() => setAt((now + 1) % items.length)} className="press -mr-2 flex h-11 shrink-0 items-center gap-1 border-l border-ink/10 pl-3 pr-1 text-[13px] font-bold tabular-nums text-ink/60 hover:text-ink">{now + 1}/{items.length}<CaretRightIcon className="h-3.5 w-3.5" /></button>}
    </section>
  );
}
