/* What Penny does with a text. Pure: state in, state and replies out.
   Every rule about money lives here, in plain code. */

import { eur, toEurCents, usd, type Cents } from "../money.ts";
import type { Person } from "../people.ts";
import { parse } from "./parse.ts";

export type Pending = { person: Person; cents: Cents; eurCents?: Cents; note?: string };

export type Account = {
  balance: Cents;
  dailyLimit: Cents;
  sentToday: Cents;
  /** euros per dollar, in millionths */
  rateMicros: number;
  pending: Pending | null;
};

export type Outcome = {
  account: Account;
  /** what Penny says, in order */
  say: string[];
  /** set only when a payment was approved and should go out now */
  pay?: Pending;
  /** the text went over the daily limit, so offer to change it */
  overLimit?: boolean;
};

export function confirmLine(p: Pending): string {
  const note = p.note ? ` for ${p.note}` : "";
  const gets = p.eurCents != null ? ` ${p.person.they} ${eur(p.eurCents)}.` : "";
  return `${usd(p.cents)} to ${p.person.name}${note}.${gets} Send it?`;
}

export function handleText(account: Account, people: Person[], text: string): Outcome {
  const say = (...lines: string[]): Outcome => ({ account, say: lines });
  const intent = parse(text);

  switch (intent.kind) {
    case "yes": {
      const p = account.pending;
      if (!p) return say("Yes to what? Tell me who and how much.");
      // Checked again here: the balance or the limit may have moved since.
      const blocked = check(account, p.cents);
      if (blocked) return { ...blocked, account: { ...account, pending: null } };
      return {
        account: {
          ...account,
          balance: account.balance - p.cents,
          sentToday: account.sentToday + p.cents,
          pending: null,
        },
        say: [`Sent. ${p.person.name} has it.`],
        pay: p,
      };
    }
    case "no":
      return account.pending
        ? { account: { ...account, pending: null }, say: ["Okay, not sent."] }
        : say("Nothing is waiting to go out.");
    case "need-amount": {
      const person = people.find((x) => x.id === intent.who);
      return person ? say(`How much for ${person.name}?`) : say(`I don't know ${title(intent.who)} yet.`);
    }
    case "send": {
      // A new request always replaces the old one, so a late "yes" can never
      // approve something you have moved on from.
      const cleared = { ...account, pending: null };
      const person = people.find((x) => x.id === intent.who);
      if (!person) return { account: cleared, say: [`I don't know ${title(intent.who)} yet.`] };
      const blocked = check(cleared, intent.cents);
      if (blocked) return blocked;
      const pending: Pending = {
        person,
        cents: intent.cents,
        note: intent.note,
        eurCents: person.currency === "EUR" ? toEurCents(intent.cents, account.rateMicros) : undefined,
      };
      return { account: { ...cleared, pending }, say: [confirmLine(pending)] };
    }
    case "unknown":
      return say("Tell me who and how much. Like: send maya 20 for dinner.");
  }
}

function check(account: Account, cents: Cents): Outcome | null {
  if (cents > account.balance) return { account, say: [`You have ${usd(account.balance)}.`] };
  if (account.sentToday + cents > account.dailyLimit)
    return {
      account,
      say: [`That goes over your ${usd(account.dailyLimit)} a day.`],
      overLimit: true,
    };
  return null;
}

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
