"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { APPS, appOf, inWords, shown, type AppId } from "@/lib/handles";
import { AppMark } from "./AppMark";
import { Prove } from "./Enter";
import { useMine } from "./Provider";
import { ArrowRightIcon } from "./icons";

export const Part = ({ id, title, words, children }: { id?: string; title: string; words?: string; children: ReactNode }) => (
  <section id={id} className="scroll-mt-24">
    <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h2>
    {words && <p className="mb-4 mt-1 max-w-[44ch] text-[16px] leading-snug text-ink/60">{words}</p>}
    {!words && <div className="h-3" />}
    {children}
  </section>
);
/** One app. What they are called there comes first, once we know it. */
const App = ({ app, title, words, children }: { app: AppId; title: string; words?: string; children: ReactNode }) => (
  <div className="flex min-h-[64px] items-center gap-3.5">
    <AppMark app={app} size={42} />
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[18px] font-bold leading-snug tracking-[-0.01em]">{title}</span>
      {words && <span className="block truncate text-[15px] leading-snug text-ink/60">{words}</span>}
    </span>
    {children}
  </div>
);
const Press = ({ onClick, children, label }: { onClick(): void; children: string; label: string }) => <button type="button" onClick={onClick} aria-label={label} className="btn shrink-0" data-size="s" data-kind="soft">{children}</button>;

/** Every account of theirs somewhere else: where money finds them, and where they can pay from. */
export function Connect() {
  const { view, me, act, open } = useMine();
  const [at, setAt] = useState<AppId | null>(null), [off, setOff] = useState<AppId | null>(null);
  const mine = me.handles, on = APPS.filter((a) => view.apps.includes(a.id) || mine.some((h) => h.app === a.id));
  const chats = ([["telegram", view.telegram], ["imessage", view.imessage]] as const).flatMap(([app, to]) => (to ? [app] : []));
  const not = APPS.filter((a) => !on.includes(a) && !chats.some((c) => c === a.id));
  // the page is drawn after it has loaded, so the browser has nothing to go to yet
  useEffect(() => { if (window.location.hash === "#connect") document.getElementById("connect")?.scrollIntoView(); }, []);
  return (
    <>
      <Part id="connect" title="Connect your accounts" words="Money sent to any of these comes to you.">
        <ul className="max-w-[460px]">
          {on.map((a) => {
            const h = mine.find((x) => x.app === a.id), sure = off === a.id;
            return (
              <li key={a.id}>
                <App app={a.id} title={h ? shown(h) : a.label} words={h ? a.label : undefined}>
                  {h ? <button type="button" aria-label={`${sure ? "Sure? " : ""}Take ${inWords(h)} off`} data-sure={sure} onBlur={() => setOff(null)} onClick={() => { if (!sure) return setOff(a.id); setOff(null); void act({ do: "take off", app: h.app, name: h.name }); }} className="quiet shrink-0">{sure ? "Sure?" : "Take off"}</button>
                    : at !== a.id && <Press label={`Connect ${a.label}`} onClick={() => setAt(a.id)}>Connect</Press>}
                </App>
                {!h && at === a.id && <div className="pb-5 pt-2 [&>form]:max-w-none"><Prove key={a.id} apps={[a.id]} at={a.id} onDone={() => setAt(null)} /></div>}
              </li>
            );
          })}
        </ul>
        {not.length > 0 && (
          <div className="mt-4 flex max-w-[460px] flex-wrap items-center gap-x-2 gap-y-2.5">
            <span className="mr-1.5 text-[15px] font-medium text-ink/60">Not on yet</span>
            {not.map((a) => <AppMark key={a.id} app={a.id} size={28} className="opacity-45 grayscale" />)}
          </div>
        )}
      </Part>
      {chats.length > 0 && (
        <Part title="Pay from your chats" words="Text Penny who, and how much. It's the same money.">
          <ul className="max-w-[460px]">
            {chats.map((app) => {
              const here = view.linkedIn === app, { label } = appOf(app)!;
              return <li key={app}><App app={app} title={label} words={!here ? undefined : app === "telegram" ? `${view.linked}'s chat` : "Your number"}><Press label={`${here ? "Unlink" : "Link"} ${label}`} onClick={() => open(app)}>{here ? "Linked" : "Link"}</Press></App></li>;
            })}
          </ul>
        </Part>
      )}
    </>
  );
}

/** On the first page, until one is connected. */
export function ConnectRow() {
  const { view, me } = useMine(), some = APPS.filter((a) => view.apps.includes(a.id)).slice(0, 3);
  if (me.handles.length || !some.length) return null;
  return (
    <Link href="/app/you#connect" className="press card flex items-center gap-3.5 !rounded-[28px] px-5 py-4 sm:px-6">
      <span className="flex shrink-0">{some.map((a, n) => <AppMark key={a.id} app={a.id} size={38} className={n ? "-ml-3.5" : ""} />)}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[18px] font-bold leading-snug tracking-[-0.01em]">Connect your accounts</span>
        <span className="block text-[15px] leading-snug text-ink/60">Get paid by username.</span>
      </span>
      <ArrowRightIcon className="h-5 w-5 shrink-0 text-ink/40" />
    </Link>
  );
}
