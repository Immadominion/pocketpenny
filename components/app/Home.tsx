"use client";

import { useEffect, useRef, useState } from "react";
import { Composer } from "@/components/chat/Composer";
import { Face } from "@/components/chat/Face";
import { Thread } from "@/components/chat/Thread";
import { usePenny } from "@/lib/demo/usePenny";
import { usd } from "@/lib/money";
import { ME, PEOPLE } from "@/lib/people";
import { Balance } from "./Balance";
import { LimitSheet } from "./LimitSheet";
import { LinkSheet, type There } from "./LinkSheet";

/* One screen. The money is on top, and everything that happens to it is a
   message underneath, with one box to say what you want. */
export default function Home() {
  const { view, ghost, unsent, face, problem, send, resend, tap, useFace, setLimit, link, unlink, setLinking } = usePenny();
  const [draft, setDraft] = useState("");
  const [limitOpen, setLimitOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [limit, setShownLimit] = useState<number | null>(null);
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
    setLimitOpen(false);
    if (limit != null) await setLimit(limit);
    setShownLimit(null);
  };

  const openLink = (open: boolean) => { setLinkOpen(open); setLinking(open); };
  // Telegram is open to everybody. Her number is only told to somebody who came with the invitation.
  const there: There | null = view?.imessage ? { app: "iMessage", to: view.imessage } : view?.telegram ? { app: "Telegram", to: view.telegram } : null;
  const invited = !!view?.imessage;
  useEffect(() => { if (invited) { setLinkOpen(true); setLinking(true); } }, [invited, setLinking]);

  return (
    <div ref={root} className="app-root">
      <header className="flex h-14 shrink-0 items-center justify-between px-5">
        {there ? (
          <button type="button" onClick={() => openLink(true)} aria-label={`Penny on ${there.app}`} className="press rounded-full">
            <Face src={ME.photo} size={44} app={there.app === "iMessage" ? "imessage" : "telegram"} ring="ring-[#F1F1F2]" priority />
          </button>
        ) : (
          <Face src={ME.photo} size={44} priority />
        )}
        <h1 className="sr-only">Penny</h1>
        <button
          type="button"
          onClick={() => setLimitOpen(true)}
          className="press flex h-11 items-center rounded-[14px] bg-white px-4 text-[15px] font-bold tabular-nums text-night"
        >
          {usd(dailyLimit)} a day
        </button>
      </header>

      <div className="app-money shrink-0">
        <Balance cents={view?.balance ?? 10_000} />
      </div>

      <nav aria-label="People" className="app-people shrink-0">
        <ul className="no-scrollbar flex gap-1 overflow-x-auto px-2">
          {PEOPLE.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => pick(p.name)}
                className="press flex w-20 flex-col items-center gap-2 rounded-2xl py-1 text-[14px] font-medium text-night"
              >
                <Face src={p.photo} size={56} app={p.app} ring="ring-[#F1F1F2]" priority />
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-label="Recents" className="relative min-h-0 flex-1 overflow-hidden rounded-t-[28px] bg-white">
        <h2 className="app-recents-title">Recents</h2>
        <Thread
          className="pb-[100px] pt-16"
          lines={view?.leo ?? []}
          ghost={ghost?.from === "leo" ? ghost : null}
          unsent={unsent.filter((t) => t.from === "leo")}
          onResend={resend}
          typing={ghost?.from === "leo"}
          approve={{ waiting: view?.waiting ?? null, face, onTap: tap, onFace: useFace }}
        />
        <div className="app-dock">
          {problem && <Notice>{problem}</Notice>}
          <Composer
            ref={box}
            value={draft}
            onValue={setDraft}
            placeholder="Who are we paying?"
            label="Text Penny"
            disabled={!view || !!ghost}
            onSend={(t) => send("leo", t)}
          />
        </div>
      </section>

      <LimitSheet
        open={limitOpen}
        value={dailyLimit / 100}
        onChange={(v) => setShownLimit(v * 100)}
        onClose={closeLimit}
      />
      {there && (
        <LinkSheet open={linkOpen} there={there} linked={view!.linked} link={link} unlink={unlink} onClose={() => openLink(false)} />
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
