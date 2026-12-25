"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpIcon } from "@/components/app/icons";
import { carryLine } from "@/lib/app/carried";
import { APP_URL } from "@/lib/site";

const IDEAS = ["@leo 20 for lunch", "@maya 15 for the tickets", "@sam 8 for that coffee", "leo@example.com 40"];
/** The box from the app. What is typed in it is there when the app opens. */
export function PayLine() {
  const [text, setText] = useState(""), [n, setN] = useState(0);
  const router = useRouter(), box = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = window.setInterval(() => document.visibilityState === "visible" && setN((i) => i + 1), 3_000); return () => clearInterval(t); }, []);
  const go = (e: FormEvent) => { e.preventDefault(); if (text.trim()) carryLine(text.trim()); router.push(APP_URL); };
  return (
    <form onSubmit={go} className="box relative flex h-[74px] items-center !rounded-[26px] pl-6 pr-2.5 text-left">
      {!text && <span aria-hidden className="hint !left-6 !right-20 text-[20px] font-medium"><span key={n}>{IDEAS[n % IDEAS.length]}</span></span>}
      <input ref={box} value={text} onChange={(e) => setText(e.target.value)} aria-label="Who, how much, and what for" autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go" maxLength={200} className="h-full min-w-0 flex-1 text-[20px] font-medium tracking-[-0.01em]" />
      <button type="submit" aria-label="Send it" className="btn !min-h-[54px] !w-[54px] !rounded-[18px] !p-0" data-kind="go"><ArrowUpIcon className="h-6 w-6" /></button>
    </form>
  );
}
