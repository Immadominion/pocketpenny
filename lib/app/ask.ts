/* Working out who is asked for what. */

import type { Cents } from "../money.ts";
import type { Friend } from "./types.ts";

/** What the sheet for asking starts with. */
export type Asking = { people?: Friend[]; cents?: Cents; note?: string };

/** One bill between everybody who was in on it. What does not divide is on whoever asks, or on the first of the others. */
export function shares(cents: Cents, others: number, me: boolean): { mine: Cents; theirs: Cents[] } | null {
  const n = others + (me ? 1 : 0), each = n ? Math.floor(cents / n) : 0, odd = cents - each * n;
  if (!others || !each) return null;
  return { mine: me ? each + odd : 0, theirs: Array.from({ length: others }, (_, i) => each + (!me && i < odd ? 1 : 0)) };
}
