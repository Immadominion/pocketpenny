/* The other side of a payment: what Penny says to the person who got it. */

import { eur, usd, type Cents } from "../money.ts";
import { ago, list } from "./say.ts";
import { read } from "./read.ts";

/** `id` is the payment's own, where it could arrive twice. */
export type Received = { id?: string; from: string; cents: Cents; eurCents?: Cents; note?: string; at: number };

const amountOf = (r: Received) => (r.eurCents != null ? eur(r.eurCents) : usd(r.cents));
export const arrived = (r: Received) => `${r.from} sent you ${amountOf(r)}${r.note ? ` for ${r.note}` : ""}.`;

/** "Leo sent you $10 for lunch 2 minutes ago." The newest three. */
export function whoPaid(got: Received[], now: number): string {
  const lines = got.slice(-3).reverse().map((g) => `${g.from} sent you ${amountOf(g)}${g.note ? ` for ${g.note}` : ""} ${ago(g.at, now)}`);
  return `${list(lines)}.`;
}

export function handleReceiver(got: Received[], text: string, now = Date.now()): string {
  const r = read(text, []);
  const total = got.reduce((sum, g) => sum + (g.eurCents ?? g.cents), 0);
  const have = got.length ? `You have ${got[0].eurCents != null ? eur(total) : usd(total)}.` : "Nothing here yet.";
  if (r.verb || r.asks === "undo") return "Sending from here comes later. For now I tell you when money lands.";
  if (r.asks === "received" || r.asks === "history" || r.asks === "landed" || r.asks === "waiting") {
    return got.length ? whoPaid(got, now) : "Nobody has sent you anything yet.";
  }
  if (r.asks === "balance" || r.asks === "limit" || r.asks === "rate") return have;
  if (r.asks === "thanks" || r.answer) return "Anytime.";
  if (r.asks === "hello") return `Hi. ${have}`;
  return `${have} I'll text you when more lands.`;
}
