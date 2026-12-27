"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { APPS, appOf, inWords, sameHandle, shown, type AppId, type Handle } from "@/lib/handles";
import type { Body } from "@/lib/app/usePennywise";
import { usd } from "@/lib/money";
import { P } from "./Money";
import { Slide } from "@/components/LimitDial";
import { AppMark } from "./AppMark";
import { Prove } from "./Enter";
import { useMine } from "./Provider";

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

/** Off to another site, once the server says where to. */
const useGo = () => { const { act } = useMine(); return async (body: Body) => { const a = await act(body); if (a?.go) window.location.assign(a.go); }; };

/** The chats they can pay from, where they are switched on. */
export const useChats = () => { const { view } = useMine(); return ([["telegram", view.telegram], ["imessage", view.imessage]] as const).flatMap(([app, to]) => (to ? [app] : [])); };

/** Every account of theirs somewhere else: where money finds them, and what they log in with. */
export function Accounts() {
  const { view, me, act } = useMine(), chats = useChats();
  const [at, setAt] = useState<AppId | null>(null), [off, setOff] = useState<string | null>(null);
  // a username can run out, and what they log in with cannot
  const old = me.logins.filter((l) => !me.handles.some((h) => sameHandle(h, l))), mine = [...me.handles, ...old], opens = (h: Handle) => me.logins.some((l) => sameHandle(l, h)), on = APPS.filter((a) => view.apps.includes(a.id) || mine.some((h) => h.app === a.id));
  // somebody can have two of the same app, and has to see both to take one off
  const rows = on.flatMap((a): { a: (typeof on)[number]; h?: Handle }[] => { const all = mine.filter((h) => h.app === a.id); return all.length ? all.map((h) => ({ a, h })) : [{ a }]; });
  const not = APPS.filter((a) => !on.includes(a) && !chats.some((c) => c === a.id));
  return (
    <>
        <ul>
          {rows.map(({ a, h }) => {
            const key = h ? `${a.id} ${h.name}` : a.id, sure = off === key;
            return (
              <li key={key}>
                <App app={a.id} title={h ? shown(h) : a.label} words={!h ? undefined : old.includes(h) ? "Log in with it again to be paid by it" : opens(h) ? a.label : `${a.label}, only to be paid by`}>
                  {h ? <button type="button" aria-label={`${sure ? "Sure? " : ""}Take ${inWords(h)} off`} data-sure={sure} onBlur={() => setOff(null)} onClick={() => { if (!sure) return setOff(key); setOff(null); void act({ do: "take off", app: h.app, name: h.name }); }} className="quiet shrink-0">{sure ? "Sure?" : "Take off"}</button>
                    : at !== a.id && <Press label={`Connect ${a.label}`} onClick={() => setAt(a.id)}>Connect</Press>}
                </App>
                {!h && at === a.id && <div className="pb-5 pt-2 [&>form]:max-w-none"><Prove key={a.id} apps={[a.id]} now={a.id} at="you" onDone={() => setAt(null)} /></div>}
              </li>
            );
          })}
        </ul>
        {not.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-2.5">
            <p className="w-full text-[15px] font-medium text-ink/60">Coming soon</p>
            {not.map((a) => <AppMark key={a.id} app={a.id} size={28} className="opacity-45 grayscale" />)}
          </div>
        )}
    </>
  );
}
/** Telegram and iMessage, the ones that are on. */
export function Chats() {
  const { view, open } = useMine(), chats = useChats();
  return (
    <ul>
      {chats.map((app) => {
        const here = view.linkedIn === app, { label } = appOf(app)!;
        return <li key={app}><App app={app} title={label} words={!here ? undefined : app === "telegram" ? `${view.linked}'s chat` : "Your number"}><Press label={`${here ? "Unlink" : "Link"} ${label}`} onClick={() => open(app)}>{here ? "Linked" : "Link"}</Press></App></li>;
      })}
    </ul>
  );
}

/** A post that pays. It is on as soon as theirs is connected, and only counts from there. */
export function Posts({ penny, onUsual }: { penny: string; onUsual(): void }) {
  const { view, me, act } = useMine(), on = !!me.posts, go = useGo();
  // how far it goes is their limit for everything, which has a place of its own under You
  const [to, setTo] = useState<number | null>(null), upTo = to ?? me.postsUpTo / 100, most = Math.floor(view.dailyLimit / 100);
  // one thing at a time goes to the server, so whatever they pick meanwhile goes right after it
  const next = useRef<number | null>(null), saving = useRef(false);
  const keep = async (v: number) => {
    next.current = v;
    if (saving.current) return;
    saving.current = true;
    while (next.current !== null) {
      const n: number = next.current;
      await act({ do: "posts up to", cents: n * 100 });
      if (next.current === n) next.current = null;
      setTo((now) => (now === n ? null : now));
    }
    saving.current = false;
  };
  const write = `https://x.com/intent/post?${new URLSearchParams({ text: `@${penny} tip @` })}`;
  return (
    <>
      <App app="x" title={me.canPost ? `@${me.posts ?? me.canPost}` : "X"} words={on ? `Up to ${usd(upTo * 100)} a day` : "Pay with a post"}>
        {me.canPost ? <button type="button" role="switch" aria-checked={on} aria-label="Pay with a post on X" onClick={() => void act({ do: "posts", on: !on })} className="grid h-11 shrink-0 place-items-center"><span className="switch" data-on={on}><i /></span></button>
          : <Press label="Connect X to pay with a post" onClick={() => void go({ do: "prove", app: "x", at: "you" })}>Connect</Press>}
      </App>
      {on && most > 5 && <div className="ml-14"><Slide value={upTo} least={5} most={most} label="How much posts can send, in dollars" onChange={setTo} onDone={(v) => void keep(v)} /></div>}
      {on && (
        <div className="post enter">
          <p><b>@{penny}</b> tip <b>@theirname</b></p>
          <small>That sends your usual, <button type="button" onClick={onUsual} className="font-bold text-ink underline decoration-ink/30 underline-offset-[3px]"><P cents={me.usual} /></button>. For another amount, say it: <b>tip @theirname 50</b> is 50 pennies, and <b>$2</b> is two dollars.</small>
          <a href={write} target="_blank" rel="noreferrer" className="btn" data-size="s">Write one</a>
          <small>The post is your yes, so it goes right away. Everyone can see it.</small>
        </div>
      )}
    </>
  );
}
/** Her own account on X. Only whoever opened Pocketpenny sees this. */
export function PennysOwn({ name, lost }: { name?: string; lost?: true }) {
  const { act } = useMine(), [sure, setSure] = useState(false), go = useGo();
  return (
    <div>
      <App app="x" title={name ? `@${name}` : "Not connected"} words={lost ? "X wants you to connect it again" : name ? "Posts to it can pay" : undefined}>
        {name && !lost ? <button type="button" data-sure={sure} onBlur={() => setSure(false)} onClick={() => { if (!sure) return setSure(true); setSure(false); void act({ do: "penny off" }); }} className="quiet shrink-0">{sure ? "Sure?" : "Take off"}</button>
          : <Press label="Connect Penny's X" onClick={() => void go({ do: "penny on" })}>Connect</Press>}
      </App>
    </div>
  );
}
