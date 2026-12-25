"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { AT_BOWL, AT_LINE, Tube } from "@/components/cast/Tube";
import { Someone, type Handle } from "@/components/cast/Someone";
import { carryLine } from "@/lib/app/carried";
import type { Look } from "@/lib/looks";
import { useBox } from "@/lib/motion/box";
import { still } from "@/lib/motion/frame";
import { APP_URL } from "@/lib/site";

const NAMES = ["jamie", "maya", "noor", "clara", "priya"];
export const CROWD: Pick<Look, "face" | "metal">[] = [{ face: "cap", metal: "gold" }, { face: "flower", metal: "rose" }, { face: "phones", metal: "blue" }, { face: "smile", metal: "copper" }, { face: "crown", metal: "violet" }, { face: "glasses", metal: "jade" }, { face: "tophat", metal: "silver" }];

/** The first question again, and this time the @ is a box. */
export default function FinalCTA() {
  const router = useRouter(), form = useRef<HTMLFormElement>(null), crowd = useRef<(Handle | null)[]>([]), back = useRef(0);
  const [text, setText] = useState(""), [n, setN] = useState(0);
  const { w, h } = useBox(form, 1200, 190);
  useEffect(() => { if (still()) return; const t = setInterval(() => document.visibilityState === "visible" && setN((i) => i + 1), 2_200); return () => clearInterval(t); }, []);
  const go = (e: FormEvent) => { e.preventDefault(); const to = text.trim().replace(/^@/, ""); if (to) carryLine(to.includes("@") ? to : `@${to}`); router.push(APP_URL); };
  const type = (v: string) => {
    setText(v.replace(/^@+/, ""));
    crowd.current.forEach((c, i) => c?.act(i % 3 === v.length % 3 ? "cheer" : "point", "grin"));
    clearTimeout(back.current);
    back.current = window.setTimeout(() => crowd.current.forEach((c) => c?.act("stand", "smile")), 900);
  };
  // the @ is as tall as the box, and its tail is the line to write on
  const k = h / 1000, tail = `${AT_LINE}C${640} 860 ${700} 940 ${860} 940H${(w / k - 80).toFixed(0)}`;
  return (
    <section id="start" className="owe">
      <h2 className="big">Who do you owe?</h2>
      <form ref={form} onSubmit={go} className="owe-form">
        <svg aria-hidden viewBox={`0 0 ${(w / k).toFixed(0)} 1000`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"><Tube d={AT_BOWL} w={104} paint="yellow" /><Tube d={tail} w={104} paint="yellow" /></svg>
        {!text && <span key={n} aria-hidden className="owe-hint">{NAMES[n % NAMES.length]}</span>}
        <input value={text} onChange={(e) => type(e.target.value)} aria-label="Their username" autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go" maxLength={60} style={{ "--fit": Math.max(0.42, Math.min(1, 9 / Math.max(1, text.length))) } as CSSProperties} />
      </form>
      <button type="button" onClick={() => form.current!.requestSubmit()} className="fat">Pay them</button>
      <div aria-hidden className="owe-crowd">{CROWD.map((c, i) => <Someone key={c.metal} ref={(e) => { crowd.current[i] = e; }} look={c} seed={i} size="100%" shoes={c.metal === "copper" ? "#0B4FE0" : "#F0432A"} />)}</div>
    </section>
  );
}
