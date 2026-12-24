"use client";

import { useEffect, useRef, useState } from "react";
import { Composer } from "@/components/chat/Composer";
import { Face } from "@/components/chat/Face";
import { Thread } from "@/components/chat/Thread";
import { usePennywise } from "@/lib/app/usePennywise";
import { usd } from "@/lib/money";
import { SITE_NAME } from "@/lib/site";
import { Balance } from "./Balance";
import { AskName, Door } from "./Door";
import { PlusIcon } from "./icons";
import { AcceptSheet, AddSheet, InviteSheet, OutSheet, YouSheet } from "./MemberSheets";
import { LimitSheet } from "./LimitSheet";
import { LinkSheet, type There } from "./LinkSheet";

/* One screen. The money is on top, and everything that happens to it is a
   message underneath, with one box to say what you want. */
export default function Home() {
  const { view, guest, act, setProblem, setWatching, ghost, unsent, face, problem, send, resend, tap, useFace, setLimit, link, unlink, setLinking } = usePennywise();
  const [draft, setDraft] = useState("");
  const [limitOpen, setLimitOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [sheet, setSheet] = useState<"add" | "out" | "invite" | "you" | null>(null);
  const [accepting, setAccepting] = useState(true);
  const [limit, setShownLimit] = useState<number | null>(null);
  const [changing, setChanging] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);

  // iOS keeps the page full height behind the keyboard, so follow what is visible
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => root.current?.style.setProperty("--visible-h", `${vv.height}px`);
    fit();
    vv.addEventListener("resize", fit);
    return () => vv.removeEventListener("resize", fit);
  }, []);

  const pick = (name: string) => {
    setDraft(`send ${name.toLowerCase()} `);
    box.current?.focus();
  };
  const dailyLimit = limit ?? view?.dailyLimit ?? 5_000;
  const closeLimit = async () => {
    if (changing) return;
    if (limit != null && limit !== view?.dailyLimit) {
      setChanging(true);
      await setLimit(limit);
      setChanging(false);
    }
    setLimitOpen(false);
    setShownLimit(null);
  };

  const openLink = (open: boolean) => { setLinkOpen(open); setLinking(open); };
  // Telegram is open to everybody. Our number is only told to somebody who came with the invitation.
  const there: There | null = view?.imessage ? { app: "iMessage", to: view.imessage } : view?.telegram ? { app: "Telegram", to: view.telegram } : null;
  const invited = !!view?.imessage;
  useEffect(() => { if (invited) { setLinkOpen(true); setLinking(true); } }, [invited, setLinking]);

  // whoever signs in next starts from a clean screen
  useEffect(() => {
    if (!guest) return;
    setSheet(null); setLimitOpen(false); setLinkOpen(false); setLinking(false); setShownLimit(null); setDraft("");
  }, [guest, setLinking]);

  const me = view?.me;
  if (guest) return <Door guest={guest} act={act} problem={problem} setProblem={setProblem} />;
  if (me && !me.name) return <AskName act={act} problem={problem} />;
  const doneAccepting = () => { setAccepting(false); window.history.replaceState(null, "", window.location.pathname); };

  return (
    <div ref={root} className="app-root">
      <header className="flex h-14 shrink-0 items-center justify-between px-5">
        <button type="button" disabled={!me} onClick={() => setSheet("you")} aria-label="You" className="press rounded-full">
          {me ? <Face src="" name={me.name} size={44} /> : <Face src="/brand/tile.jpg" size={44} priority />}
        </button>
        <h1 className="sr-only">{SITE_NAME}</h1>
        <button
          type="button"
          onClick={() => setLimitOpen(true)}
          className="press flex h-11 items-center rounded-[14px] bg-white px-4 text-[15px] font-bold tabular-nums text-night"
        >
          {usd(dailyLimit)} a day
        </button>
      </header>

      <div className="app-money shrink-0">
        <Balance cents={view?.balance ?? 0} euros={me?.euros} />
        <div className="mt-5 flex gap-2 px-5">
          <button type="button" disabled={!me} onClick={() => setSheet("add")} className="press h-12 flex-1 rounded-[18px] bg-night text-[16px] font-bold text-white disabled:opacity-60">
            Add money
          </button>
          <button type="button" disabled={!view?.balance && !me?.euros} onClick={() => setSheet("out")} className="press h-12 flex-1 rounded-[18px] bg-white text-[16px] font-bold text-night disabled:opacity-60">
            Take out
          </button>
        </div>
      </div>

      <nav aria-label="People" className="app-people shrink-0">
        <ul className="no-scrollbar flex gap-1 overflow-x-auto px-2">
          <li>
            <button type="button" disabled={!me} onClick={() => setSheet("invite")} className="press flex w-20 flex-col items-center gap-2 rounded-2xl py-1 text-[14px] font-medium text-night">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-white"><PlusIcon className="h-6 w-6" /></span>
              Add friend
            </button>
          </li>
          {me?.people.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => pick(p.name)}
                className="press flex w-20 flex-col items-center gap-2 rounded-2xl py-1 text-[14px] font-medium text-night"
              >
                <Face src="" name={p.name} size={56} />
                <span className="max-w-full truncate">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-label="Recents" className="relative min-h-0 flex-1 overflow-hidden rounded-t-[28px] bg-white">
        <h2 className="app-recents-title">Recents</h2>
        <Thread
          className="pb-[100px] pt-16"
          lines={view?.lines ?? []}
          ghost={ghost}
          unsent={unsent}
          onResend={resend}
          typing={!!ghost}
          approve={{ waiting: view?.waiting ?? null, face, onTap: tap, onFace: useFace }}
        />
        <div className="app-dock">
          {problem && <Notice>{problem}</Notice>}
          <Composer
            ref={box}
            value={draft}
            onValue={setDraft}
            placeholder="Who are we paying?"
            label={`Text ${SITE_NAME}`}
            disabled={!view || !!ghost}
            onSend={send}
          />
        </div>
      </section>

      <LimitSheet
        open={limitOpen}
        value={dailyLimit / 100}
        busy={changing}
        onChange={(v) => setShownLimit(v * 100)}
        onClose={closeLimit}
      />
      {there && (
        <LinkSheet open={linkOpen} there={there} linked={view!.linked} link={link} unlink={unlink} onClose={() => openLink(false)} />
      )}
      {me && (
        <>
          <AddSheet open={sheet === "add"} lines={view!.lines} act={act} setWatching={setWatching} onClose={() => setSheet(null)} />
          <OutSheet open={sheet === "out"} balance={view!.balance} euros={me.euros} act={act} onClose={() => setSheet(null)} />
          <InviteSheet open={sheet === "invite"} people={me.people} act={act} onClose={() => setSheet(null)} />
          <YouSheet open={sheet === "you"} me={me} chat={there?.app} act={act} onChat={() => { setSheet(null); openLink(true); }} onClose={() => setSheet(null)} />
          <AcceptSheet from={accepting ? view!.invitation?.from : undefined} act={act} onClose={doneAccepting} />
        </>
      )}
    </div>
  );
}

export function Notice({ children }: { children: string }) {
  return (
    <p role="status" className="pop mx-auto mb-2.5 w-fit rounded-full bg-night px-4 py-2 text-center text-[14px] font-medium text-white" data-side="them">
      {children}
    </p>
  );
}
