"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Face } from "@/components/chat/Face";
import type { Line, View } from "@/lib/demo/demo";
import { usePenny, type Who } from "@/lib/demo/usePenny";
import { eur } from "@/lib/money";
import { ME, personById } from "@/lib/people";
import { ChatPhone } from "./ChatPhone";

const MAYA = personById("maya")!;

/** What is worth trying next, given what has happened so far. */
function ideasFor(view: View | null): string[] {
  if (!view || view.waiting) return [];
  const paid = view.leo.filter((l) => l.kind === "money");
  if (view.moving) return ["did maya get it"];
  if (!paid.length) return ["send maya 20 for dinner", "send dad and sam 10 each"];
  return ["did maya get it", "how much do i have left", "send dad and sam 10 each", "send dad 60"];
}
const gotMoney = (view: View | null) => (view?.maya ?? []).filter((l): l is Extract<Line, { kind: "money" }> => l.kind === "money");

/* Two phones side by side. On a phone there is room for one, so you hold Leo's,
   and a switch at the top picks up Maya's. */
export default function TryPenny() {
  const penny = usePenny();
  const { view, ghost, unsent, face, problem, send, resend, tap, useFace, startOver } = penny;
  const [holding, setHolding] = useState<Who>("leo");
  const arrived = gotMoney(view);
  const seen = useRef<number | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);

  // money landed on the phone you are not looking at
  const newest = arrived.at(-1);
  useEffect(() => {
    if (!view) return;
    const id = newest?.id ?? 0;
    if (seen.current == null || holding === "maya") { seen.current = id; setBanner(null); return; }
    if (newest && id > seen.current)
      setBanner({ id, text: `Leo sent you ${eur(newest.eurCents ?? newest.cents)}${newest.note ? ` for ${newest.note}` : ""}.` });
  }, [view, newest, holding]);

  return (
    <main className="try-stage">
      <header className="try-top">
        <Link href="/" className="flex h-11 items-center gap-2.5" aria-label="Penny, home">
          <Image src="/brand/penny.png" alt="" width={32} height={32} priority className="h-8 w-8 object-contain" />
          <span className="try-word font-display text-[22px] font-bold leading-none tracking-tight text-ink">Penny</span>
        </Link>
        <h1 className="try-line text-[17px] font-medium text-ink/75">
          You&apos;re Leo. Text Penny, and watch Maya&apos;s phone.
        </h1>
        <div role="group" aria-label="Whose phone" className="try-switch">
          {([["leo", ME.name, ME.photo], ["maya", MAYA.name, MAYA.photo]] as const).map(([who, name, photo]) => (
            <button key={who} type="button" aria-pressed={holding === who} onClick={() => setHolding(who)} className="press try-tab">
              <Face src={photo} size={26} priority />
              {name}
              {who === "maya" && banner && <span className="h-2 w-2 rounded-full bg-jade-600" aria-label="new message" />}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={startOver}
          disabled={!view || view.moving || !!ghost}
          className="press h-11 rounded-full bg-white/75 px-4 text-[15px] font-bold text-night hover:bg-white disabled:opacity-50"
        >
          Start over
        </button>
      </header>

      <div className="try-pair" data-holding={holding}>
        <ChatPhone
          className="try-leo"
          name={ME.name}
          photo={ME.photo}
          app={ME.app}
          lines={view?.leo ?? []}
          ghost={ghost?.from === "leo" ? ghost : null}
          unsent={unsent.filter((t) => t.from === "leo")}
          onResend={resend}
          busy={!view || !!ghost || !!face}
          approve={{ waiting: view?.waiting ?? null, face, onTap: tap, onFace: useFace }}
          ideas={ideasFor(view)}
          placeholder="Who are we paying?"
          problem={problem}
          onSend={(t) => send("leo", t)}
          banner={
            banner && (
              <button type="button" onClick={() => setHolding("maya")} className="try-banner pop" data-side="them" key={banner.id}>
                <Face src={MAYA.photo} size={36} app={MAYA.app} />
                <span className="min-w-0 flex-1 text-left leading-snug">
                  <span className="block text-[13px] font-bold text-ink/60">Maya&apos;s phone</span>
                  <span className="block truncate text-[16px] font-medium text-ink">{banner.text}</span>
                </span>
                <span className="text-[15px] font-bold text-jade-700">See it</span>
              </button>
            )
          }
        />
        <ChatPhone
          className="try-maya"
          name={MAYA.name}
          photo={MAYA.photo}
          app={MAYA.app}
          lines={view?.maya ?? []}
          ghost={ghost?.from === "maya" ? ghost : null}
          unsent={unsent.filter((t) => t.from === "maya")}
          onResend={resend}
          busy={!view || !!ghost}
          ideas={arrived.length ? ["who paid me", "how much do i have"] : []}
          placeholder="Text Penny"
          onSend={(t) => send("maya", t)}
        />
      </div>
      <p className="try-foot">Test money. It goes back when you&apos;re done.</p>
    </main>
  );
}
