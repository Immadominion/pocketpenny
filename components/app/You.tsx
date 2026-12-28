"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { pushHere, pushOff } from "@/lib/app/push";
import { centsOf } from "@/lib/app/draft";
import { appOf, type AppId } from "@/lib/handles";
import type { Look } from "@/lib/looks";
import { EUROS } from "@/lib/mode";
import { usd } from "@/lib/money";
import { SITE_NAME } from "@/lib/site";
import { LimitDial } from "@/components/LimitDial";
import { AppMark } from "./AppMark";
import { CardEditor, CardTop } from "./Card";
import { Accounts, Chats, PennysOwn, Posts, useChats } from "./Connect";
import { useFaceWord } from "./Enter";
import { KeyNews, Keys } from "./Key";
import { P, Sign } from "./Money";
import { PinRow } from "./Pin";
import { Seats } from "./Seats";
import { useHere, useMine } from "./Provider";
import { Much } from "./Send";
import { COINS, Either } from "./Sheets";
import { BellIcon, CaretLeftIcon, CaretRightIcon, DownloadIcon, FingerprintIcon, HandCoinsIcon, LinkIcon, LockIcon, SendIcon, SwapIcon, UsersIcon } from "./icons";
import { useInstall, useTell } from "./useTell";

/** One thing about them, and the page it opens. Its address is `/app/you#id`, so "back" goes back. */
type Thing = { id: string; icon: ReactNode; title: string; now: ReactNode; /** nothing there yet, and they want it */ wants?: boolean; name?: string; words: string; page: ReactNode };

export default function You() { return useHere().view ? <Mine /> : null; }
function Mine() {
  const { view, me, act, setLook, setLimit } = useMine();
  const word = useFaceWord(), router = useRouter(), chats = useChats(), { at, go, back } = useAt();
  // whoever is here next starts at the front
  const bye = async () => { await pushOff(); await act({ do: "sign out" }); router.replace("/app"); };
  const [look, show] = useState(me.look), [name, setName] = useState(me.name), [why, setWhy] = useState<string | null>(null);
  const [limit, setShown] = useState<number | null>(null), [busy, setBusy] = useState(false), [others, setOthers] = useState<"in" | "sure" | "out">("in");
  const byeOthers = async () => { if (others !== "sure") return setOthers("sure"); setOthers((await act({ do: "sign out", everywhere: true, endpoint: await pushHere() })) ? "out" : "in"); };
  // tried on here first, and kept once they settle on it
  const t = useRef(0), latest = useRef<Look | null>(null), keep = useRef(setLook);
  keep.current = setLook;
  const wear = (l: Look) => { show(l); latest.current = l; clearTimeout(t.current); t.current = window.setTimeout(() => { latest.current = null; void keep.current(l); }, 700); };
  useEffect(() => () => { clearTimeout(t.current); if (latest.current) void keep.current(latest.current); }, []);

  const daily = limit ?? view.dailyLimit / 100;
  const has = [...new Set([...me.logins, ...me.handles].map((h) => h.app))], linked = chats.filter((c) => c === view.linkedIn);
  const card = <CardEditor look={look} onLook={wear} name={name} onName={(n) => { setName(n); setWhy(null); }} onNameDone={() => { if (name.trim() && name !== me.name) void act({ do: "name", name }, setWhy); else setName(me.name); }} />;
  const things: (Thing | false)[] = [
    { id: "connect", icon: <LinkIcon />, title: "Accounts", now: has.length ? <Marks apps={has} /> : "None yet", wants: !has.length, name: "Your accounts", words: "Log in with any of these, on any device. Money sent to them comes to you.", page: <Accounts /> },
    chats.length > 0 && { id: "chats", icon: <SendIcon />, title: "Pay from a chat", now: linked.length ? <Marks apps={linked} /> : "Link one", name: "Pay from your chats", words: "Text Penny who, and how much. It's the same money.", page: <Chats /> },
    !!view.x && { id: "posts", icon: <AppMark app="x" size={42} />, title: "Pay with a post", now: me.posts ? `Up to ${usd(me.postsUpTo)} a day` : me.canPost ? "Off" : "Connect X", words: "Name Penny in a post on X, and she pays whoever you name.", page: <Posts penny={view.x} onUsual={() => go("usual")} /> },
    { id: "usual", icon: <Sign className="!m-0 !h-[42px] !w-[42px]" />, title: "Usual tip", now: <P cents={me.usual} />, name: "Your usual tip", words: "What goes when you tip somebody and don't say how much.", page: <Usual onDone={back} /> },
    { id: "pin", icon: <LockIcon />, title: "PIN", now: me.pin === "on" ? "On" : me.pin ? "Off" : "Pick one", wants: me.pin !== "on", name: "Your PIN", words: "Logging in shows your money. Your PIN sends it.", page: <PinRow /> },
    { id: "key", icon: <FingerprintIcon />, title: "Key", now: me.keys.length === 1 ? "1 device" : `${me.keys.length} devices`, name: "Your key", words: "For big payments, taking money out, and a new PIN. It never leaves your devices.", page: <Keys /> },
    { id: "limit", icon: <HandCoinsIcon />, title: "Daily limit", now: usd(view.dailyLimit), name: `When to ask for ${word}`, words: "Up to this much a day, your PIN is enough. Past it, you show your key.", page: (
      <>
        <div><LimitDial value={daily} onChange={setShown} /></div>
        {limit != null && limit * 100 !== view.dailyLimit && (
          <div className="enter mt-4 flex gap-2">
            <button type="button" disabled={busy} className="btn" data-size="s" onClick={async () => { setBusy(true); await setLimit(limit * 100); setBusy(false); setShown(null); }}>{busy ? "Waiting" : `Make it $${limit}`}</button>
            <button type="button" disabled={busy} className="btn" data-size="s" data-kind="soft" onClick={() => setShown(null)}>Leave it</button>
          </div>
        )}
      </>
    ) },
    EUROS && { id: "coin", icon: <SwapIcon />, title: "When I'm paid", now: me.coin === "EUR" ? "Euros" : "Pennies", name: "When I'm paid, I get", words: "Friends send what they have, and you get this.", page: <Either label="What you get" all={COINS} value={me.coin} onPick={(coin) => void act({ do: "coin", coin })} /> },
    !!view.penny && { id: "penny", icon: <AppMark app="x" size={42} />, title: "Penny's own X", now: view.penny.lost ? "Connect it again" : view.penny.name ? `@${view.penny.name}` : "Not connected", wants: !view.penny.name || view.penny.lost, words: "Only you see this. Sign in on X as Penny first, not as yourself.", page: <PennysOwn {...view.penny} /> },
    !!view.seats && { id: "seats", icon: <UsersIcon />, title: "Room for people", now: view.seats.left ? `${view.seats.left} more` : "Full", wants: view.seats.left <= 3, words: "Only you see this. Everybody who comes in costs a little XLM, and it comes from here.", page: <Seats {...view.seats} /> },
  ];
  const open = things.find((x): x is Thing => x && x.id === at), looks = at === "card";
  return (
    <main className="you">
      <h1 className="sr-only">You</h1>
      <div className="you-card">{card}<p role="alert" className="px-7 pt-3 empty:pt-0 text-[15px] font-medium text-[#B3372B]">{why}</p></div>
      <section aria-label={open ? open.name ?? open.title : "About you"} className="card you-more">
        {open || looks ? (
          <div key={at} className="enter you-page">
            <header className="flex items-center gap-1.5">
              <button type="button" onClick={back} aria-label="Back" className="press -ml-2.5 grid h-11 w-11 place-items-center rounded-full"><CaretLeftIcon className="h-[22px] w-[22px]" /></button>
              <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.02em]">{open ? open.name ?? open.title : "How you look"}</h2>
            </header>
            {open ? <><p className="mb-6 mt-1 max-w-[62ch] text-pretty text-[16px] leading-snug text-ink/60">{open.words}</p>{open.page}</> : <div className="mt-3">{card}<p role="alert" className="px-3 pt-3 text-[15px] font-medium text-[#B3372B]">{why}</p></div>}
          </div>
        ) : (
          <div className="you-list">
            <button type="button" onClick={() => go("card")} aria-label="Change how you look" className="you-me press"><CardTop look={look} size={72} /><span>{me.name}<CaretRightIcon className="h-4 w-4 text-ink/35" /></span></button>
            <div className="empty:hidden [&>*]:mb-3 [&>*]:mt-1"><KeyNews /></div>
            <ul>
              {things.map((x) => x && (
                <li key={x.id}>
                  <button type="button" onClick={() => go(x.id)} className="row you-row">
                    <span className="you-icon">{x.icon}</span>
                    <span className="min-w-0 flex-1 truncate text-[18px] font-bold tracking-[-0.01em]">{x.title}</span>
                    <span className="you-now" data-wants={x.wants}>{x.now}</span>
                    <CaretRightIcon className="h-4 w-4 shrink-0 text-ink/35" />
                  </button>
                </li>
              ))}
              <Tell />
            </ul>
            <div className="you-bye">
              <button type="button" onClick={() => void bye()} className="quiet">Log out</button>
              <button type="button" data-sure={others === "sure"} disabled={others === "out"} onBlur={() => setOthers((o) => (o === "sure" ? "in" : o))} onClick={() => void byeOthers()} className="quiet text-right">{others === "sure" ? "Sure? It also stops your links and what repeats" : others === "out" ? "Only this device now" : "Log out everywhere else"}</button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
/** Which thing is open is in the address, so a link can open one and "back" closes it. */
function useAt() {
  const [at, setAt] = useState(""), mine = useRef(false);
  useEffect(() => {
    const look = () => { const h = window.location.hash.slice(1); setAt(h.includes("=") ? "" : h); if (!h) mine.current = false; };
    look();
    window.addEventListener("popstate", look);
    window.addEventListener("hashchange", look);
    return () => { window.removeEventListener("popstate", look); window.removeEventListener("hashchange", look); };
  }, []);
  const go = (id: string) => { window.history[at ? "replaceState" : "pushState"](null, "", `#${id}`); mine.current ||= !at; setAt(id); };
  const back = () => { if (mine.current) return window.history.back(); window.history.replaceState(null, "", window.location.pathname); setAt(""); };
  return { at, go, back };
}
const Marks = ({ apps }: { apps: AppId[] }) => <span className="flex -space-x-1.5">{apps.slice(0, 4).map((a) => <AppMark key={a} app={a} size={28} />)}<span className="sr-only">{apps.map((a) => appOf(a)!.label).join(", ")}</span></span>;

/** What "tip" sends when nobody says how much. */
function Usual({ onDone }: { onDone(): void }) {
  const { me, act } = useMine(), [much, setMuch] = useState(`${me.usual}`), [why, setWhy] = useState<string | null>(null), [busy, setBusy] = useState(false), cents = centsOf(much);
  return (
    <form className="mx-auto max-w-[460px]" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const ok = await act({ do: "usual", cents }, setWhy); setBusy(false); if (ok) onDone(); }}>
      <Much value={much} onChange={(v) => { setMuch(v); setWhy(null); }} label="How many pennies you usually tip" among={[5, 10, 25, 50, 100]} />
      <p role="alert" className="min-h-[24px] pt-3 text-center text-[15px] font-medium text-[#B3372B]">{why}</p>
      <button type="submit" disabled={busy || !cents || cents === me.usual} className="btn w-full">{busy ? "One moment" : "Keep it"}</button>
      <p className="mt-4 text-pretty text-[16px] leading-snug text-ink/60">Say <b className="font-bold text-ink">tip maya</b> in a chat, or <b className="font-bold text-ink">tip @maya</b> in a post, and this is what goes.</p>
    </form>
  );
}
/** Notifications, and a place on the home screen, which an iPhone wants first. */
function Tell() {
  const { view, act } = useMine(), { telling, busy, turn } = useTell(), install = useInstall(), on = telling === "on";
  const row = "row you-row", word = "min-w-0 flex-1 truncate text-[18px] font-bold tracking-[-0.01em]";
  return (
    <>
      {install && <li><button type="button" onClick={install} className={row}><span className="you-icon"><DownloadIcon /></span><span className={word}>Keep it with your apps</span><CaretRightIcon className="h-4 w-4 shrink-0 text-ink/35" /></button></li>}
      {(on || telling === "off") && <li><button type="button" role="switch" aria-checked={on} disabled={busy} onClick={() => { if (!on && !view.unlocked) void act({ do: "open" }); else void turn(!on); }} className={row}><span className="you-icon"><BellIcon /></span><span className={word}>Notifications</span><span className="switch" data-on={on}><i /></span></button></li>}
      {(telling === "home" || telling === "never") && <li className={`${row} !min-h-0`}><span className="you-icon"><BellIcon /></span><span className="min-w-0 flex-1 text-pretty text-[15px] leading-snug text-ink/60">{telling === "home" ? `To hear when money comes, put ${SITE_NAME} on your home screen. Tap Share, then Add to Home Screen.` : "Notifications are off for this site. Your browser's settings turn them on."}</span></li>}
    </>
  );
}
