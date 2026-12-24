/* What somebody may be called. Money hangs on it, so a name that could be taken for
   one of Penny's words, or for somebody else, is not one. Pure, because the page asks too. */

import type { Person } from "../people.ts";
import { read } from "./read.ts";
import { isKnown, whoIs } from "./words.ts";

export const tidyName = (said: string) => { const n = said.normalize("NFKC").trim().replace(/[‘’ʼ`]/g, "'"); return n.charAt(0).toUpperCase() + n.slice(1); };

/** Letters nobody can tell from plain Latin ones at a glance. */
const TWINS = Object.fromEntries("ıi øo đd ðd łl ɓb ɗd ƙk ŋn аa вb еe ѕs іi јj кk мm нh оo рp сc тt уy хx ԁd ԛq ԝw һh ӏl αa βb εe ηn ιi κk νv οo ρp τt υu χx".split(" ").map(([twin, latin]) => [twin, latin]));
/** What a name looks like at a glance. Two people whose names look the same count as one name. */
const looks = (name: string) => [...name.replaceAll("I", "l").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")].map((c) => TWINS[c] ?? c).join("")
  .replaceAll("rn", "m").replaceAll("vv", "w");
/** A name is written in one of these. Of the Latin letters only those people's names are really written with. */
const ALPHABETS = [
  /^[a-zßæœøđðþłıŋɓɗƙə\p{M}']+$/iu,
  ...["Greek", "Cyrillic", "Armenian", "Georgian", "Hebrew", "Arabic", "Devanagari", "Bengali", "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam",
    "Sinhala", "Thai", "Lao", "Tibetan", "Myanmar", "Khmer", "Ethiopic", "Adlam", "Nko", "Tifinagh", "Mongolian"].map((s) => new RegExp(`^[\\p{Script=${s}}\\p{M}']+$`, "u")),
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}ー\p{M}]+$/u,
];

/** Why a name would get in the way of understanding a text. Tried on the reader itself, because money hangs on it. */
export function nameTrouble(name: string, others: string[] = []): string | undefined {
  // some letters are invisible, and would make two names that look the same
  if (!/^\p{L}[\p{L}\p{M}']{1,19}$/u.test(name) || /\p{Default_Ignorable_Code_Point}/u.test(name)) return "One word, just letters.";
  if (!ALPHABETS.some((a) => a.test(name.normalize("NFD")))) return "Use letters from one alphabet.";
  const them = { id: "them", name } as Person, low = name.toLowerCase();
  const reads = [`send ${low} 20`, `pay 20 to ${low} for lunch`, `${low} 5`].every((text) => {
    const r = read(text, [them]);
    return !r.stranger && r.groups.length === 1 && r.groups[0].who[0]?.id === "them" && !!r.groups[0].amount;
  });
  if (isKnown(low) || !reads) return `"${name}" is a word I use. Try another name.`;
  const close = others.find((o) => looks(o) === looks(name) || whoIs(low, [{ id: "o", name: o } as Person]) || whoIs(o.toLowerCase(), [them]));
  return close ? `That's too close to ${close}. Try another name.` : undefined;
}
