/* What somebody began on the front page, taken apart: who, how much, what for. */

import { appOf, handleIn, type AppId, type Handle } from "../handles.ts";
import type { Cents } from "../money.ts";
import type { Every, Friend } from "./types.ts";

export type Who = { handle: Handle; person?: undefined } | { person: Friend; handle?: undefined };
export type Draft = { who?: Who; cents?: Cents; note?: string; /** the ask that this pays */ ask?: string; every?: Every };

const AMOUNT = /(^|[\s,])(\$?\d{1,5}(?:[.,]\d{1,2})?)(\s?(?:dollars?|bucks|usd|\$))?(?=$|[\s,.!?])/i;
/** "2", "$2" and "2.50", all in dollars (or in euros). */
export const wholeOf = (s: string): Cents => {
  const m = /^\$?(\d{0,6})(?:[.,](\d{0,2}))?$/.exec(s.trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : 0;
};
/** Said in dollars, and not in pennies. */
export const inDollars = (s: string) => /[$.,]/.test(s);
/** A plain number is pennies, everywhere. "$2" and "2.50" are dollars. */
export const centsOf = (s: string): Cents => (inDollars(s) ? wholeOf(s) : /^\d{1,6}$/.test(s.trim()) ? Number(s) : 0);
/** "5 pennies", "5 cents", "5p", "50¢" and "a penny" */
const PENNIES = /(^|[\s,])(?:(\d{1,5})\s?(?:pennies|pennys|cents?|p|c|¢)|(?:a|one|1)\s?penny)(?=$|[\s,.!?])/i;
/** Something nobody should guess about: more than one person, a question, a yes. Pocketpenny answers those. */
const TALK = /\b(and|each|both|everyone|split|yes|no|cancel|how|what|when|who|why|balance|help)\b|\?/i;
const OFTEN = /\b(?:every\s+(week|month)|(week|month)ly)\b/i;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The app a bare @ is taken for: the first that has usernames and works today. */
export const usualOf = (apps: AppId[]): AppId => apps.find((a) => appOf(a)!.asks === "username") ?? "telegram";
/** Null when it is better answered than guessed at. */
export function draftOf(text: string, people: Friend[], usual?: AppId): Draft | null {
  const often = OFTEN.exec(text), every = often ? ((often[1] ?? often[2]).toLowerCase() as Every) : undefined;
  let rest = ` ${text.replace(OFTEN, " ").trim()} `, who: Who | undefined;
  const found = handleIn(rest, usual);
  if (found) { who = { handle: found.handle }; rest = ` ${found.rest} `; }
  else {
    const named = [...people].sort((a, b) => b.name.length - a.name.length).filter((p) => {
      const r = new RegExp(`(^|\\s)${escape(p.name)}(?=$|[\\s,.!?])`, "i");
      if (!r.test(rest)) return false;
      rest = rest.replace(r, " ");
      return true;
    });
    if (named.length > 1) return null;
    if (named[0]) who = { person: named[0] };
  }
  // the note is taken out first: "for 2 coffees" is not two dollars
  const said = /\sfor\s+(?!\$?\d+(?:[.,]\d+)?\s*(?:pennies|pennys|cents?|p|c|¢)?\s*$)(.+?)\s*$/i.exec(rest);
  let note = said?.[1];
  if (said) rest = `${rest.slice(0, said.index)} `;
  const small = PENNIES.exec(rest), much = small ?? AMOUNT.exec(rest);
  let cents = small ? Number(small[2] ?? 1) : much ? (much[3] ? wholeOf : centsOf)(much[2]) : undefined;
  if (much) rest = rest.replace(much[0], " ");
  else if (note) {
    // "send leo for lunch 20"
    const late = /\s(\$?\d{1,5}(?:[.,]\d{1,2})?)$/.exec(note), few = PENNIES.exec(note);
    if (late) { cents = centsOf(late[1]); note = note.slice(0, late.index); }
    else if (few && few.index + few[0].length === note.length) { cents = Number(few[2] ?? 1); note = note.slice(0, few.index); }
  }
  if (!who && TALK.test(` ${rest} ${note ?? ""}`)) return null;
  if (who && /\b(and|each|both|split)\b/i.test(rest)) return null;
  const left = rest.replace(/\b(send|pay|tip|give|to|please|pls|wire|transfer|for|a|the)\b/gi, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  // "@leo 20 lunch": what is left over is what it is for
  if (!note && who && left) note = left;
  if (!who && !cents) return null;
  if (!who && left) return null;
  return { who, cents: cents || undefined, note: note?.trim().slice(0, 60) || undefined, ...(every ? { every } : {}) };
}
