import { Bubble } from "@/components/chat/Bubble";
import { Face } from "@/components/chat/Face";
import { eur, usd, type Cents } from "@/lib/money";
import type { Person } from "@/lib/people";

export type Payment = {
  dir: "out" | "in";
  person: Person;
  cents: Cents;
  eurCents?: Cents;
  note?: string;
};

/** A payment is a message. Who, how much, what for. */
export function MoneyBubble({ dir, person, cents, eurCents, note }: Payment) {
  const out = dir === "out";
  return (
    <Bubble side={out ? "me" : "them"} tone={out ? "ink" : "soft"} className="min-w-[212px] max-w-[17.5rem]">
      <div className="p-4 pb-[18px]">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-[13px] font-bold ${
            out ? "bg-white/[0.12] text-white/85" : "bg-ink/[0.06] text-ink/70"
          }`}
        >
          <Face src={person.photo} size={20} />
          {out ? `You sent ${person.name}` : `${person.name} sent you`}
        </span>
        <p className="mt-2.5 text-[36px] font-bold leading-[1.05] tracking-[-0.035em]">{usd(cents)}</p>
        {note && <p className="mt-1 text-[17px] leading-snug first-letter:uppercase">{`For ${note}`}</p>}
        {eurCents != null && (
          <p className="mt-0.5 text-[15px] leading-snug text-white/60">{`${person.name} got ${eur(eurCents)}`}</p>
        )}
      </div>
    </Bubble>
  );
}
