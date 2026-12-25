"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { APPS, inWords } from "@/lib/handles";
import type { Look } from "@/lib/looks";
import { SITE_NAME } from "@/lib/site";
import { LimitDial } from "@/components/LimitDial";
import { AppMark } from "./AppMark";
import { CardEditor } from "./Card";
import { Prove, useFaceWord } from "./Enter";
import { useHere, useMine } from "./Provider";
import { COINS, Either, thereOf } from "./Sheets";

export default function You() { return useHere().view ? <Mine /> : null; }
function Mine() {
  const { view, me, act, setLook, setLimit, open } = useMine();
  const word = useFaceWord(), router = useRouter();
  // whoever is here next starts at the front
  const bye = (everywhere?: boolean) => void act({ do: "sign out", everywhere }).then(() => router.replace("/app"));
  const [look, show] = useState(me.look), [name, setName] = useState(me.name), [why, setWhy] = useState<string | null>(null);
  const [limit, setShown] = useState<number | null>(null), [busy, setBusy] = useState(false), [adding, setAdding] = useState(false), [off, setOff] = useState<string | null>(null);
  // tried on here first, and kept once they settle on it
  const t = useRef(0), latest = useRef<Look | null>(null), keep = useRef(setLook);
  keep.current = setLook;
  const wear = (l: Look) => { show(l); latest.current = l; clearTimeout(t.current); t.current = window.setTimeout(() => { latest.current = null; void keep.current(l); }, 700); };
  useEffect(() => () => { clearTimeout(t.current); if (latest.current) void keep.current(latest.current); }, []);

  const there = thereOf(view), mine = me.handles, more = APPS.filter((a) => view.apps.includes(a.id) && !mine.some((h) => h.app === a.id));
  const daily = limit ?? view.dailyLimit / 100;
  return (
    <main className="mx-auto grid w-full max-w-[1000px] items-start gap-x-16 gap-y-12 px-5 pb-24 pt-9 lg:grid-cols-[440px_1fr]">
      <div>
        <CardEditor look={look} onLook={wear} name={name} onName={(n) => { setName(n); setWhy(null); }} onNameDone={() => { if (name.trim() && name !== me.name) void act({ do: "name", name }, undefined, setWhy); else setName(me.name); }} />
        <p role="alert" className="px-7 pt-3 text-[15px] font-medium text-[#B3372B]">{why}</p>
      </div>
      <div className="grid gap-11">
        <Part title="Pay me here" words={mine.length ? "Money sent to any of these comes to you." : "Add a username, and money sent to it comes to you."}>
          <ul className="grid gap-1">
            {mine.map((h) => (
              <li key={h.app} className="flex h-12 items-center gap-3 text-[18px] font-bold">
                <AppMark app={h.app} size={32} /><span className="truncate">{inWords(h)}</span>
                <button type="button" aria-label={`${off === h.app ? "Sure? " : ""}Take ${inWords(h)} off`} onClick={() => { if (off !== h.app) return setOff(h.app); setOff(null); void act({ do: "take off", app: h.app, name: h.name }); }} onBlur={() => setOff(null)} className="quiet shrink-0 font-medium" data-sure={off === h.app}>{off === h.app ? "Sure?" : "Take off"}</button>
              </li>
            ))}
          </ul>
          {more.length > 0 && (adding ? <div className="enter mt-3 [&>div]:justify-items-start [&>form]:mx-0"><Prove apps={more.map((a) => a.id)} onDone={() => setAdding(false)} /></div> : <button type="button" onClick={() => setAdding(true)} className="btn mt-3" data-size="s" data-kind="soft">Add {mine.length ? "another" : "a username"}</button>)}
        </Part>
        <Part title={`When to ask for ${word}`} words="Up to this much a day, holding the button is enough. Past it, it has to be you.">
          <div className="max-w-[420px]"><LimitDial value={daily} onChange={setShown} /></div>
          {limit != null && limit * 100 !== view.dailyLimit && (
            <div className="enter mt-4 flex gap-2">
              <button type="button" disabled={busy} className="btn" data-size="s" onClick={async () => { setBusy(true); await setLimit(limit * 100); setBusy(false); setShown(null); }}>{busy ? "Waiting" : `Make it $${limit}`}</button>
              <button type="button" disabled={busy} className="btn" data-size="s" data-kind="soft" onClick={() => setShown(null)}>Leave it</button>
            </div>
          )}
        </Part>
        <Part title="When I'm paid, I get"><Either label="What you get" all={COINS} value={me.coin} onPick={(coin) => void act({ do: "coin", coin })} /></Part>
        {there && (
          <Part title={`${SITE_NAME} in your chats`} words="Pay from a chat. It's the same money.">
            <button type="button" onClick={() => open("chat")} className="btn" data-size="s" data-kind="soft"><AppMark app={there.app} size={24} />{view.linked ? "Linked" : `Link ${there.app === "imessage" ? "iMessage" : "Telegram"}`}</button>
          </Part>
        )}
        <div className="flex flex-wrap gap-x-7 border-t border-ink/10 pt-5">
          <button type="button" onClick={() => bye()} className="quiet">Sign out</button>
          <button type="button" onClick={() => bye(true)} className="quiet">Sign out everywhere</button>
        </div>
      </div>
    </main>
  );
}
const Part = ({ title, words, children }: { title: string; words?: string; children: ReactNode }) => (
  <section>
    <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h2>
    {words && <p className="mb-4 mt-1 max-w-[44ch] text-[16px] leading-snug text-ink/60">{words}</p>}
    {!words && <div className="h-3" />}
    {children}
  </section>
);
