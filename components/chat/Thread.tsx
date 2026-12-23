"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { MoneyBubble } from "@/components/app/MoneyBubble";
import { TextBubble, type Tone } from "@/components/chat/Bubble";
import type { Line, View } from "@/lib/demo/demo";
import type { Text } from "@/lib/demo/usePenny";

type Approve = {
  waiting: View["waiting"];
  /** Face ID is open, or being set up */
  face: "making" | "asking" | null;
  onTap(does: "yes" | "no", id: string): void;
  onFace(id: string): void;
};

const sideOf = (l?: Line) => (!l ? null : l.kind === "money" ? (l.dir === "out" ? "me" : "them") : l.from === "me" ? "me" : "them");

/** The messages. Yes and Not now hang off the read-back they answer, and nowhere else. */
export function Thread({
  lines, ghost, unsent = [], onResend, typing, approve, theirs = "soft", top, className = "",
}: {
  lines: Line[];
  /** a text that has just been sent and not answered yet */
  ghost?: { text: string; key?: string } | null;
  /** texts that did not go */
  unsent?: Text[];
  onResend?(t: Text): void;
  typing?: boolean;
  approve?: Approve;
  /** the colour of Penny's bubbles, picked for the wallpaper behind them */
  theirs?: Tone;
  top?: ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const settled = useRef(false);
  const waiting = typing ? null : approve?.waiting;
  // only the newest read-back of this payment carries the buttons
  const asks = waiting ? lines.findLast((l) => l.kind === "text" && l.asks === waiting.id)?.id : undefined;
  const owed = unsent.filter((t) => t.key !== ghost?.key);
  const state = `${lines.length}.${ghost?.text ?? ""}.${owed.length}.${typing}.${asks}.${lines.at(-1)?.kind === "money" && (lines.at(-1) as { status: string }).status}`;

  // the newest message always sits just above the box
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const smooth = settled.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "instant" });
    settled.current = lines.length > 0;
  }, [state, lines.length]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.scrollTo({ top: el.scrollHeight, behavior: "instant" }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shown: (Line & { owed?: Text })[] = [
    ...lines,
    ...owed.map((t) => ({ id: -1, kind: "text" as const, from: "me" as const, text: t.text, key: t.key, owed: t })),
    ...(ghost ? [{ id: -1, kind: "text" as const, from: "me" as const, text: ghost.text, key: ghost.key }] : []),
  ];

  return (
    <div ref={box} className={`no-scrollbar h-full overflow-y-auto overscroll-contain px-4 ${className}`}>
      {top}
      <ol className="flex flex-col" aria-live="polite">
        {shown.map((line, i) => {
          const side = sideOf(line)!, prev = shown[i - 1], next = shown[i + 1];
          return (
            <li
              // a text keeps its place on screen when the server's copy replaces it
              key={line.kind === "text" && line.from === "me" ? (line.key ?? `at-${i}`) : line.id}
              className={`pop ${!prev ? "" : sideOf(prev) === side ? "mt-1.5" : "mt-3"} ${side === "me" ? "self-end" : "self-start"}`}
              data-side={side}
            >
              {line.kind === "money" ? (
                <MoneyBubble {...line} tone={side === "me" ? "ink" : theirs} />
              ) : (
                <TextBubble side={side} tone={side === "me" ? "ink" : theirs} tail={sideOf(next) !== side || next?.kind === "money"}>
                  {line.text}
                </TextBubble>
              )}
              {line.owed && (
                <button
                  type="button"
                  disabled={!!ghost}
                  onClick={() => onResend?.(line.owed!)}
                  className="press ml-auto flex h-11 items-center rounded-xl px-2 text-[14px] font-medium text-ink/75 disabled:opacity-50"
                >
                  Not sent.&nbsp;<b className="font-bold text-night">Try again</b>
                </button>
              )}
              {approve && waiting && line.id === asks && <Answer {...approve} waiting={waiting} />}
            </li>
          );
        })}
        {typing && (
          <li className="pop mt-3 self-start" data-side="them">
            <TextBubble side="them" tone={theirs}>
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
  );
}

function Answer({ waiting, face, onTap, onFace }: Approve & { waiting: NonNullable<View["waiting"]> }) {
  const byFace = waiting.needs === "face";
  return (
    <div className="pop mt-2.5 flex w-[17.5rem] max-w-full gap-2" data-side="them">
      <button
        type="button"
        disabled={!!face}
        onClick={() => onTap("no", waiting.id)}
        className="press h-12 flex-1 rounded-[18px] bg-mist text-[16px] font-bold text-night disabled:opacity-50"
      >
        Not now
      </button>
      <button
        type="button"
        disabled={!!face}
        onClick={() => (byFace ? onFace(waiting.id) : onTap("yes", waiting.id))}
        className="press h-12 flex-[1.45] whitespace-nowrap rounded-[18px] bg-jade-600 text-[16px] font-bold text-white hover:bg-jade-700 disabled:opacity-70"
      >
        {!byFace ? "Yes" : face === "making" ? "Setting up" : face === "asking" ? "Waiting" : "Use Face ID"}
      </button>
    </div>
  );
}
