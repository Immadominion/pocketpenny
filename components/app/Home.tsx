"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { TextBubble } from "@/components/chat/Bubble";
import { Face } from "@/components/chat/Face";
import { handleText, type Account } from "@/lib/brain/brain";
import { usd } from "@/lib/money";
import { ME, PEOPLE, personById } from "@/lib/people";
import { Balance } from "./Balance";
import { ArrowUpIcon } from "./icons";
import { LimitSheet } from "./LimitSheet";
import { MoneyBubble, type Payment } from "./MoneyBubble";

type Item =
  | { id: number; kind: "text"; from: "me" | "penny"; text: string }
  | ({ id: number; kind: "money" } & Payment)
  | { id: number; kind: "day"; label: string };

type NewItem = Item extends infer T ? (T extends Item ? Omit<T, "id"> : never) : never;

const START: Account = {
  balance: 48_210,
  dailyLimit: 5_000,
  sentToday: 0,
  rateMicros: 855_000,
  pending: null,
};

const RECENTS: Item[] = [
  { id: 3, kind: "day", label: "Yesterday" },
  { id: 4, kind: "money", dir: "out", person: personById("dad")!, cents: 4_000, note: "his birthday" },
  { id: 5, kind: "money", dir: "in", person: personById("mei")!, cents: 1_400, note: "coffee" },
];

/* One screen. The money is on top, and everything that happens to it is a
   message underneath, with one box to say what you want. */
export default function Home() {
  const [account, setAccount] = useState(START);
  const [items, setItems] = useState<Item[]>(RECENTS);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const nextId = useRef(100);
  const root = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);

  const add = useCallback((...more: NewItem[]) => {
    setItems((old) => [...old, ...more.map((m) => ({ ...m, id: nextId.current++ }) as Item)]);
  }, []);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // iOS keeps the page full height behind the keyboard, so follow what is visible
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => root.current?.style.setProperty("--visible-h", `${vv.height}px`);
    fit();
    vv.addEventListener("resize", fit);
    return () => vv.removeEventListener("resize", fit);
  }, []);

  // the newest message always sits just above the box
  const settled = useRef(false);
  useLayoutEffect(() => {
    const el = thread.current;
    if (!el) return;
    const smooth = settled.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "instant" });
    settled.current = true;
  }, [items, typing, account.pending]);

  useEffect(() => {
    const el = thread.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.scrollTo({ top: el.scrollHeight, behavior: "instant" }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const send = useCallback(
    (text: string) => {
      if (!text.trim() || typing) return;
      const out = handleText(account, PEOPLE, text);
      add({ kind: "text", from: "me", text: text.trim() });
      setDraft("");
      setTyping(true);
      timers.current.push(
        window.setTimeout(() => {
          setTyping(false);
          setAccount(out.account);
          const replies: NewItem[] = out.say.map((t) => ({ kind: "text", from: "penny", text: t }));
          if (out.pay) replies.unshift({ kind: "money", dir: "out", ...out.pay });
          add(...replies);
        }, 520),
      );
    },
    [account, add, typing],
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(draft);
  };

  const pick = (name: string) => {
    setDraft(`send ${name.toLowerCase()} `);
    box.current?.focus();
  };

  const waiting = account.pending != null && !typing;

  return (
    <div ref={root} className="app-root">
      <header className="flex h-14 shrink-0 items-center justify-between px-5">
        <Face src={ME.photo} size={44} priority />
        <h1 className="sr-only">Penny</h1>
        <button
          type="button"
          onClick={() => setLimitOpen(true)}
          className="press flex h-11 items-center rounded-[14px] bg-white px-4 text-[15px] font-bold tabular-nums text-night"
        >
          {usd(account.dailyLimit)} a day
        </button>
      </header>

      <div className="app-money shrink-0">
        <Balance cents={account.balance} />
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
        <div
          ref={thread}
          className="no-scrollbar h-full overflow-y-auto overscroll-contain px-4 pt-16"
          // the last message must clear the dock, and clear Yes when it is there
          style={{ paddingBottom: waiting ? 162 : 100 }}
        >
          <ol className="flex flex-col" aria-live="polite">
            {items.map((it, i) => (
              <Row key={it.id} item={it} prev={items[i - 1]} next={items[i + 1]} fresh={it.id >= 100} />
            ))}
            {typing && (
              <li className="pop mt-3 self-start" data-side="them">
                <TextBubble side="them" tone="soft">
                  <span aria-label="Penny is typing" className="typing">
                    <i />
                    <i />
                    <i />
                  </span>
                </TextBubble>
              </li>
            )}
          </ol>
        </div>

        <div className="app-dock">
          {waiting && (
            <div className="pop mb-2.5 flex gap-2" data-side="me">
              <button
                type="button"
                onClick={() => send("no")}
                className="press h-[52px] flex-1 rounded-[20px] bg-mist text-[17px] font-bold text-night"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={() => send("yes")}
                className="press h-[52px] flex-[1.6] rounded-[20px] bg-jade-600 text-[17px] font-bold text-white hover:bg-jade-700"
              >
                Yes
              </button>
            </div>
          )}
          <form onSubmit={onSubmit} className="app-box">
            <input
              ref={box}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Who are we paying?"
              aria-label="Text Penny"
              autoComplete="off"
              autoCapitalize="none"
              enterKeyHint="send"
              maxLength={200}
              className="h-full min-w-0 flex-1 bg-transparent pl-5 text-[17px] text-ink outline-none placeholder:text-ink/45"
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={!draft.trim() || typing}
              className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-night text-white disabled:bg-mist disabled:text-ink/35"
            >
              <ArrowUpIcon className="h-5 w-5" />
            </button>
          </form>
        </div>
      </section>

      <LimitSheet
        open={limitOpen}
        value={account.dailyLimit / 100}
        onChange={(v) => setAccount((a) => ({ ...a, dailyLimit: v * 100 }))}
        onClose={() => setLimitOpen(false)}
      />
    </div>
  );
}

function sideOf(it?: Item): "me" | "them" | null {
  if (!it || it.kind === "day") return null;
  if (it.kind === "money") return it.dir === "out" ? "me" : "them";
  return it.from === "me" ? "me" : "them";
}

function Row({ item, prev, next, fresh }: { item: Item; prev?: Item; next?: Item; fresh: boolean }): ReactNode {
  if (item.kind === "day")
    return <li className="py-4 text-center text-[13px] font-medium text-ink/45 first:pt-0">{item.label}</li>;
  const side = sideOf(item)!;
  const gap = !prev || prev.kind === "day" ? "" : sideOf(prev) === side ? "mt-1.5" : "mt-3";
  // like any chat app, only the last bubble in a run gets the tail
  const tail = item.kind === "money" || sideOf(next) !== side;
  return (
    <li className={`${gap} ${side === "me" ? "self-end" : "self-start"} ${fresh ? "pop" : ""}`} data-side={side}>
      {item.kind === "money" ? (
        <MoneyBubble {...item} />
      ) : (
        <TextBubble side={side} tone={side === "me" ? "ink" : "soft"} tail={tail}>
          {item.text}
        </TextBubble>
      )}
    </li>
  );
}
