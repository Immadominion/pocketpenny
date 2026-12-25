import { REAL } from "@/lib/mode";
import { listed } from "../marks";
import { FaqRow } from "./FaqRow";
import { Reveal } from "./Reveal";

const faqs = (on: string[]) => [
  { q: "Do they need Pennywise first?", a: "No. They sign in with the username you typed, and the money is there." },
  { q: "Where is the money until then?", a: "In your own account, set aside. Call it back any time. After 7 days it comes back by itself." },
  { q: "What if somebody else gets the link?", a: "The link opens nothing alone. Only whoever has that username can claim it." },
  { q: "Which apps work today?", a: `${on.length ? `${listed(on)}. The others are` : "They are"} switched on one at a time.` },
  { q: "Is it real money?", a: REAL ? "Yes, dollars and euros. Start small." : "Not yet. You get $20 of practice money to try everything with." },
  { q: "Who can move my money?", a: "You. We only pass on what you say yes to, and only up to the daily limit you set. That is locked into the account itself." },
  { q: "What if I lose my phone?", a: "Sign in on another device that has your passkeys. If every copy is gone, nobody can open the account, not even us." },
  { q: "Who sees what I send?", a: "Nobody but you gets your voice notes. Your browser turns them into words, and some browsers do that online. The person you pay sees the short note you send. The amount goes on a public record under a number, without your name." },
];

export default function FAQ({ on }: { on: string[] }) {
  return (
    <section id="faq" className="bg-white py-[14vh]">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 lg:grid-cols-[380px_1fr]">
        <h2 className="font-display text-[clamp(44px,6vw,80px)] font-bold leading-[0.94] tracking-[-0.03em] lg:sticky lg:top-24 lg:self-start">Wait, but</h2>
        <Reveal><div>{faqs(on).map((f) => <FaqRow key={f.q} q={f.q} a={f.a} />)}</div></Reveal>
      </div>
    </section>
  );
}
