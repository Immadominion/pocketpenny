/* The other side of a payment: what the person who got it hears. */

import { both, eur, type Cents } from "../money.ts";
import { ago, list } from "./say.ts";

/** `id` is the payment's own, where it could arrive twice. */
export type Received = { id?: string; from: string; cents: Cents; eurCents?: Cents; note?: string; at: number };

const amountOf = (r: Received) => (r.eurCents != null ? eur(r.eurCents) : both(r.cents));
export const arrived = (r: Received) => `${r.from} sent you ${amountOf(r)}${r.note ? ` for ${r.note}` : ""}.`;

/** "Leo sent you $10 for lunch 2 minutes ago." The newest three. */
export function whoPaid(got: Received[], now: number): string {
  const lines = got.slice(-3).reverse().map((g) => `${g.from} sent you ${amountOf(g)}${g.note ? ` for ${g.note}` : ""} ${ago(g.at, now)}`);
  return `${list(lines)}.`;
}
