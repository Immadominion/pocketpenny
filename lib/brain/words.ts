/* The words we know, and how far a slip of the thumb may be from them. */

import type { Person } from "../people.ts";

/** Every word with a meaning here. A word on this list is never mistaken for a name. */
const KNOWN = new Set(
  `yes yeah yea yep yup yh ye ya yah sure ok okay okey k kk fine alright aight confirm confirmed approve approved correct
  no n nope nah na naa nay cancel stop abort dont not never nevermind nvm later leave forget scrap skip drop wait hold hang
  send pay tip give transfer wire shoot sent paid gave spend spent
  actually make change instead meant mean only just rather sorry oops sry add also plus and or remove without
  each apiece both between split total altogether them share shared everyone person per
  how much many what whats who whos when where why is it its that this do does did done has have had was will would can could
  get got gotten receive received land landed arrive arrived gone went through there yet
  balance left remaining account wallet limit rate euro euros dollar dollars buck bucks cent cents money cash
  ask request charge collect owe owes from last recent history payment payments today again waiting
  for to of on in at the a an my your his her their me i we you u he she they us
  please pls plz thanks thank thx ty hi hello hey yo help then now go ahead pocketpenny every more less double half same
  because cos cuz coz but so if with about like maybe back some over off out another extra all
`.split(/\s+/),
);

/** Words that are people too. They are only heard as one where a name goes: "will you send maya 20" is not to Will. */
export const ALSO_NAMES = new Set(["will", "may", "bill", "hope", "cash", "buck", "ty"]);

/** One slip: a missing, doubled or extra letter, or two swapped. Not a different letter, which is a different word. */
export function isSlip(typed: string, word: string): boolean {
  if (typed === word) return true;
  const [a, b] = [typed, word];
  if (a.length === b.length) {
    const i = [...a].findIndex((c, n) => c !== b[n]);
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (long.length - short.length !== 1) return false;
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.slice(i) === long.slice(i + 1);
}

const isOneOff = (a: string, b: string) => a.length === b.length && [...a].filter((c, i) => c !== b[i]).length === 1;
const squeeze = (w: string) => w.replace(/(.)\1+/g, "$1");

/** Slips in words too short to correct by rule. */
const SHORT: Record<string, string> = { yse: "yes", yas: "yes", fr: "for", fro: "for", ofr: "for", forr: "for", snd: "send", sned: "send", sedn: "send", pya: "pay", amke: "make", sendit: "send", adn: "and", nd: "and" };

/** "yesss" and "sned" become words we know. Anything else comes back as it was. */
export function tidy(word: string): string {
  const w = word.replaceAll("'", "");
  if (SHORT[w]) return SHORT[w];
  if (KNOWN.has(w)) return w;
  for (const k of KNOWN) if (squeeze(k) === squeeze(w)) return k;
  if (w.length < 3) return w;
  for (const k of KNOWN) if (k.length >= 4 && (isSlip(w, k) || (k.length >= 6 && isOneOff(w, k)))) return k;
  return w;
}

/**
 * The strict reading, used for a yes. Only stretched letters ("yesss") and the slips
 * listed above are forgiven, because "end it" is one letter away from "send it".
 */
export function plainWord(word: string): string {
  const w = word.replaceAll("'", "");
  return SHORT[w] ?? (/(.)\1\1/.test(w) ? squeeze(w) : w);
}

export const isKnown = (word: string) => KNOWN.has(tidy(word));
/** Spelled exactly like one of our words. Anything else may be somebody. */
export const isPlain = (word: string) => KNOWN.has(word.replaceAll("'", ""));

/** Who a word names, allowing a slip. Short names allow less, because Dad and Dan are two people. */
export function whoIs(word: string, people: Person[]): Person | undefined {
  const w = word.replace(/'s$/, "").replaceAll("'", "");
  const exact = people.find((p) => p.name.toLowerCase() === w);
  if (exact || KNOWN.has(w)) return exact;
  const near = people.filter(({ name }) => {
    const n = name.toLowerCase();
    if (squeeze(w) === squeeze(n)) return true;
    return isSlip(w, n) && (n.length >= 4 ? w.length >= 3 : w.length === n.length);
  });
  // close to two people is close to nobody
  return near.length === 1 ? near[0] : undefined;
}

/** Someone the word might have meant. Only ever used to ask, never to pay. */
export function mightBe(word: string, people: Person[]): Person | undefined {
  return people.find(({ name }) => {
    const n = name.toLowerCase();
    return isOneOff(word, n) || (word.length >= 2 && isSlip(word, n));
  });
}
