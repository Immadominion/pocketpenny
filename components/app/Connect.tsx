"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { APPS, appOf, inWords, sameHandle, shown, type AppId, type Handle } from "@/lib/handles";
import type { Body } from "@/lib/app/usePennywise";
import { usd } from "@/lib/money";
import { Slide } from "@/components/LimitDial";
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

/** Off to another site, once the server says where to. */
const useGo = () => { const { act } = useMine(); return async (body: Body) => { const a = await act(body); if (a?.go) window.location.assign(a.go); }; };

/** Every account of theirs somewhere else: where money finds them, and where they can pay from. */
export function Connect() {
  const { view, me, act, open } = useMine();
  const [at, setAt] = useState<AppId | null>(null), [off, setOff] = useState<string | null>(null);
  // a username can run out, and what they log in with cannot
  const old = me.logins.filter((l) => !me.handles.some((h) => sameHandle(h, l))), mine = [...me.handles, ...old], opens = (h: Handle) => me.logins.some((l) => sameHandle(l, h)), on = APPS.filter((a) => view.apps.includes(a.id) || mine.some((h) => h.app === a.id));
  // somebody can have two of the same app, and has to see both to take one off
  const rows = on.flatMap((a): { a: (typeof on)[number]; h?: Handle }[] => { const all = mine.filter((h) => h.app === a.id); return all.length ? all.map((h) => ({ a, h })) : [{ a }]; });
  const chats = ([["telegram", view.telegram], ["imessage", view.imessage]] as const).flatMap(([app, to]) => (to ? [app] : []));
  const not = APPS.filter((a) => !on.includes(a) && !chats.some((c) => c === a.id));
  // the page is drawn after it has loaded, so the browser has nothing to go to yet
  useEffect(() => { const at = window.location.hash.slice(1); if (["connect", "chats", "penny"].includes(at)) document.getElementById(at)?.scrollIntoView(); }, []);
  return (
    <>
      <Part id="connect" title="Your accounts" words="Log in with any of these, on any device. Money sent to them comes to you.">
        <ul className="max-w-[460px]">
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
          <div className="mt-4 flex max-w-[460px] flex-wrap items-center gap-x-2 gap-y-2.5">
            <span className="mr-1.5 text-[15px] font-medium text-ink/60">Not on yet</span>
            {not.map((a) => <AppMark key={a.id} app={a.id} size={28} className="opacity-45 grayscale" />)}
          </div>
        )}
      </Part>
      {(chats.length > 0 || view.x) && (
        <Part id="chats" title="Pay from your chats" words="Text Penny who, and how much. It's the same money.">
          <ul className="max-w-[460px]">
            {chats.map((app) => {
              const here = view.linkedIn === app, { label } = appOf(app)!;
              return <li key={app}><App app={app} title={label} words={!here ? undefined : app === "telegram" ? `${view.linked}'s chat` : "Your number"}><Press label={`${here ? "Unlink" : "Link"} ${label}`} onClick={() => open(app)}>{here ? "Linked" : "Link"}</Press></App></li>;
            })}
            {view.x && <li><Posts penny={view.x} /></li>}
          </ul>
        </Part>
      )}
      {view.penny && <Penny {...view.penny} />}
    </>
  );
}

/** A post that pays. It is on as soon as theirs is connected, and only counts from there. */
function Posts({ penny }: { penny: string }) {
  const { view, me, act } = useMine(), on = !!me.posts, go = useGo();
  // how far it goes is their limit for everything, which is further down on this page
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
  const write = `https://x.com/intent/post?${new URLSearchParams({ text: `@${penny} send $5 to @` })}`;
  return (
    <>
      <App app="x" title={me.canPost ? `@${me.posts ?? me.canPost}` : "X"} words={on ? `Up to ${usd(upTo * 100)} a day` : "Pay with a post"}>
        {me.canPost ? <button type="button" role="switch" aria-checked={on} aria-label="Pay with a post on X" onClick={() => void act({ do: "posts", on: !on })} className="grid h-11 shrink-0 place-items-center"><span className="switch" data-on={on}><i /></span></button>
          : <Press label="Connect X to pay with a post" onClick={() => void go({ do: "prove", app: "x", at: "you" })}>Connect</Press>}
      </App>
      {on && most > 5 && <div className="ml-14"><Slide value={upTo} least={5} most={most} label="How much posts can send, in dollars" onChange={setTo} onDone={(v) => void keep(v)} /></div>}
      {on && (
        <div className="post enter">
          <p><b>@{penny}</b> send $5 to <b>@theirname</b> for lunch</p>
          <a href={write} target="_blank" rel="noreferrer" className="btn" data-size="s">Write one</a>
          <small>The post is your yes, so it goes right away. Everyone can see it.</small>
        </div>
      )}
    </>
  );
}
/** Something about their posts on X, until they have seen it. */
const News = ({ title, saw, children }: { title: string; saw: "saw why" | "saw posts"; children: ReactNode }) => {
  const { act } = useMine();
  return (
    <section aria-label={title} className="enter flex items-center gap-3.5 px-3">
      <AppMark app="x" size={48} />
      <span className="min-w-0 flex-1">
        <span className="block text-[18px] font-bold leading-snug tracking-[-0.01em]">{title}</span>
        <span className="block text-pretty text-[16px] leading-snug text-ink/60">{children}</span>
      </span>
      <Press label="Got it" onClick={() => void act({ do: saw })}>Got it</Press>
    </section>
  );
};
/** Penny answers a post where everybody can read it, so why it paid nobody is only said here. And paying with one comes on by itself, so that is said too. */
export function PostNews() {
  const { view, me } = useMine();
  if (me.unpaid) return <News title="Your post paid nobody" saw="saw why">{me.unpaid}</News>;
  if (!view.x || !me.newPosts) return null;
  return <News title="You can pay with a post" saw="saw posts">&ldquo;@{view.x} send $5 to @them&rdquo;. Up to {usd(me.postsUpTo)} a day. <Link href="/app/you#chats" className="font-semibold text-ink underline underline-offset-2">Change that</Link></News>;
}
/** Her own account on X. Only whoever opened Pocketpenny sees this. */
function Penny({ name, lost }: { name?: string; lost?: true }) {
  const { act } = useMine(), [sure, setSure] = useState(false), go = useGo();
  return (
    <Part id="penny" title="Penny's own X" words="Only you see this. Sign in on X as Penny first, not as yourself.">
      <div className="max-w-[460px]">
        <App app="x" title={name ? `@${name}` : "Not connected"} words={lost ? "X wants you to connect it again" : name ? "Posts to it can pay" : undefined}>
          {name && !lost ? <button type="button" data-sure={sure} onBlur={() => setSure(false)} onClick={() => { if (!sure) return setSure(true); setSure(false); void act({ do: "penny off" }); }} className="quiet shrink-0">{sure ? "Sure?" : "Take off"}</button>
            : <Press label="Connect Penny's X" onClick={() => void go({ do: "penny on" })}>Connect</Press>}
        </App>
      </div>
    </Part>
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
