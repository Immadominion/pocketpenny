"use client";

import { useRef, useState } from "react";
import type { Act, Mouth } from "@/components/cast/rig";
import { Someone, type Handle } from "@/components/cast/Someone";
import { EUROS, REAL } from "@/lib/mode";
import { listed } from "../marks";

type Row = { q: string; a: string; act: Act; mouth: Mouth };
const faqs = (on: string[]): Row[] => [
  { q: "Do they need Pocketpenny first?", a: "No. They log in with the username you typed, and the money is there.", act: "cheer", mouth: "grin" },
  { q: "Where is the money until then?", a: "In your own account, set aside. Call it back any time. After 7 days it comes back by itself.", act: "point", mouth: "smile" },
  { q: "What if somebody else gets the link?", a: "The link opens nothing alone. Only whoever has that username can claim it.", act: "shrug", mouth: "smirk" },
  { q: "Which apps work today?", a: `${on.length ? `${listed(on)}. The others are` : "They are"} switched on one at a time.`, act: "point", mouth: "smile" },
  { q: "What else can it do?", a: "Ask a friend for money, split a bill, or get paid by a link of your own. The rent can go by itself every month, and your savings can fill up the same way.", act: "carry", mouth: "grin" },
  { q: "What is a penny?", a: "What everything here is counted in. A hundred of them make a dollar, and one is enough to send.", act: "jump", mouth: "smile" },
  { q: "Is it real money?", a: REAL ? `Yes, ${EUROS ? "dollars and euros" : "dollars"}, counted in pennies. Start small.` : "Not yet. You get 2,000 pennies of practice money to try everything with.", act: REAL ? "cheer" : "shrug", mouth: REAL ? "grin" : "flat" },
  { q: "Who can move my money?", a: "You. We only pass on what you say yes to, and only up to the daily limit you set. That is locked into the account itself.", act: "stand", mouth: "smirk" },
  { q: "What if I lose my phone?", a: "Log in on another one. You see your money right away, and your PIN sends it, up to your daily limit. Anything bigger takes your key.", act: "jump", mouth: "oh" },
  { q: "Who sees what I send?", a: "Nobody but you gets your voice notes. Your browser turns them into words, and some browsers do that online. The person you pay sees the short note you send. The amount goes on a public record under a number, without your name.", act: "carry", mouth: "flat" },
];

/** Somebody with one eye and a lot of questions. */
export default function FAQ({ on }: { on: string[] }) {
  const [open, setOpen] = useState<number | null>(0), who = useRef<Handle>(null), all = faqs(on);
  const now = open === null ? { act: "stand" as Act, mouth: "smile" as Mouth } : all[open];
  return (
    <section id="faq" className="wait">
      <div className="wait-side">
        <h2 className="big">Wait, but</h2>
        <Someone ref={who} look={{ face: "smile", metal: "violet" }} act={now.act} mouth={now.mouth} size="100%" className="wait-who" />
      </div>
      <div className="wait-list">
        {all.map((f, i) => (
          <div key={f.q} data-open={open === i || undefined} className="wait-row">
            <h3><button type="button" aria-expanded={open === i} aria-controls={`a${i}`} onClick={() => setOpen(open === i ? null : i)}>{f.q}</button></h3>
            <div id={`a${i}`} className="acc-panel" data-open={open === i}><div><p>{f.a}</p></div></div>
          </div>
        ))}
      </div>
    </section>
  );
}
