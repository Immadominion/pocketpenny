/* What somebody may be called. Money hangs on it, so a name that could be taken for
   one of Penny's words, or for somebody else, is not one. Pure, because the page asks too. */

import type { Person } from "../people.ts";
import { read } from "./read.ts";
import { isKnown, whoIs } from "./words.ts";

export const tidyName = (said: string) => { const n = said.trim().replace(/[‘’ʼ`]/g, "'"); return n.charAt(0).toUpperCase() + n.slice(1); };

/** Why a name would get in the way of understanding a text. Tried on the reader itself, because money hangs on it. */
export function nameTrouble(name: string, others: string[] = []): string | undefined {
  if (!/^\p{L}[\p{L}\p{M}']{1,19}$/u.test(name)) return "One word, just letters.";
  const them = { id: "them", name } as Person, low = name.toLowerCase();
  const reads = [`send ${low} 20`, `pay 20 to ${low} for lunch`, `${low} 5`].every((text) => {
    const r = read(text, [them]);
    return !r.stranger && r.groups.length === 1 && r.groups[0].who[0]?.id === "them" && !!r.groups[0].amount;
  });
  if (isKnown(low) || !reads) return `"${name}" is a word I use. Try another name.`;
  const close = others.find((o) => whoIs(low, [{ id: "o", name: o } as Person]) || whoIs(o.toLowerCase(), [them]));
  return close ? `That's too close to ${close}. Try another name.` : undefined;
}
