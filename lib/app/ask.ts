/* Working out who is asked for what. */

import type { Cents } from "../money.ts";
import { draftOf } from "./draft.ts";
import type { Friend } from "./types.ts";

/** What the sheet for asking starts with. */
export type Asking = { people?: Friend[]; cents?: Cents; note?: string };

/** One bill between everybody who was in on it. What does not divide is on whoever asks, or on the first of the others. */
export function shares(cents: Cents, others: number, me: boolean): { mine: Cents; theirs: Cents[] } | null {
  const n = others + (me ? 1 : 0), each = n ? Math.floor(cents / n) : 0, odd = cents - each * n;
  if (!others || !each) return null;
  return { mine: me ? each + odd : 0, theirs: Array.from({ length: others }, (_, i) => each + (!me && i < odd ? 1 : 0)) };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "ask maya 12 for lunch". Null when it does not begin like that. */
export function askOf(text: string, all: Friend[]): Asking | null {
  const said = /^\s*(?:ask|request)\b(.*)$/i.exec(text);
  if (!said) return null;
  let rest = ` ${said[1]} `;
  const people = [...all].sort((a, b) => b.name.length - a.name.length).filter((p) => {
    const r = new RegExp(`(^|\\s)${escape(p.name)}(?=$|[\\s,.!?])`, "i");
    if (!r.test(rest)) return false;
    rest = rest.replace(r, " ");
    return true;
  });
  // "ask for 12", "ask maya for 12 for lunch": that first "for" is not what it was for
  rest = rest.replace(/^([^\d$]*?)\bfor\s+(?=\$?\d)/i, "$1").replace(/\b(?:and|both|from|me|us)\b|,/gi, " ").replace(/\s+/g, " ");
  const d = draftOf(rest, []);
  return { ...(people.length ? { people } : {}), ...(d?.cents ? { cents: d.cents } : {}), ...(d?.note ? { note: d.note } : {}) };
}
