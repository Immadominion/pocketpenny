/* Reads a text the way a person types it, with no model and no network.
   It only reads. Whether anything may be sent is decided in brain.ts. */

import type { Cents } from "../money.ts";
import type { Person } from "../people.ts";
import { ALSO_NAMES, isKnown, plainWord, tidy, whoIs } from "./words.ts";

export type Amount = { cents: Cents; currency: "USD" | "EUR" | "other"; /** how it was said, while it is being read: a plain number, or in dollars */ as?: "plain" | "dollars" };
export type Group = { who: Person[]; amount?: Amount; note?: string };

export type Question =
  | "balance" | "limit" | "landed" | "history" | "received" | "waiting" | "rate" | "undo" | "request"
  | "hello" | "help" | "thanks";

export type Reading = {
  /** set only when the whole text is that and nothing else */
  answer?: "yes" | "no" | "hold";
  asks?: Question;
  forwarded: boolean;
  /** wants it to happen later, or again and again */
  later: boolean;
  /** a word like send or pay */
  verb: boolean;
  /** "tip maya": without an amount it is their usual */
  tip: boolean;
  /** an amount was said in dollars */
  dollars: boolean;
  /** "and sam 5 too" */
  adds: boolean;
  /** people named after "not", "remove" or "without" */
  drops: Person[];
  /** "just maya" */
  keeps: boolean;
  /** 5 more, 5 less, double, half */
  scale?: "more" | "less" | "double" | "half";
  /** each person gets it, or it is shared out */
  share?: "each" | "total";
  groups: Group[];
  /** a number was there but could not be trusted */
  unclear: boolean;
  /** a name nobody has */
  stranger?: string;
  /** Every other word outside a note, as typed, with whether it came after the amount or after "to".
      A group looks through them for names. */
  others: { word: string; after: boolean; to: boolean }[];
};

type Token =
  | { kind: "word"; w: string; raw: string; at: number; end: number }
  | { kind: "amount"; amount: Amount | null; at: number; end: number }
  | { kind: "when" | "comma" | "ask"; at: number; end: number };

const TOKEN =
  /(?<money>-?\s?[$€£₦]\s?-?[\d.,]*\d(?:k\b)?)|(?<num>-?(?:(?<!\p{L})\.)?(?:\d[\d.,]*)?\d(?:k\b|st\b|nd\b|rd\b|th\b|[ap]m\b)?\s?[$€£₦]?)|(?<word>\p{L}[\p{L}\p{M}']*)|(?<comma>[,&+;])|(?<ask>\?)/giu;

const UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const COINS: Record<string, Amount["currency"] | "cents"> = {
  dollar: "USD", dollars: "USD", buck: "USD", bucks: "USD", usd: "USD", cent: "cents", cents: "cents", c: "cents", pennies: "cents", pennys: "cents", p: "cents",
  euro: "EUR", euros: "EUR", eur: "EUR",
  pound: "other", pounds: "other", quid: "other", gbp: "other", naira: "other", ngn: "other", yen: "other", pesos: "other",
};

/** "20", "1,250.50" and "2k" are numbers. "20,50" and "20.555" could mean two things, so they are not. */
function toCents(raw: string): Cents | null {
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d{1,2}))?(k)?$/i.exec(raw.replace(/[$€£₦\s]/g, ""));
  if (!m || (!m[1] && !m[2])) return null;
  const cents = (Number((m[1] ?? "0").replaceAll(",", "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"))) * (m[3] ? 1000 : 1);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
const currencyIn = (s: string): Amount["currency"] => (s.includes("€") ? "EUR" : /[£₦]/.test(s) ? "other" : "USD");

/** Every apostrophe, dash and thumb in one form. Same length as the original, so positions still match. */
export const flatten = (s: string) => s.replace(/[‘’ʼ`]/g, "'").replace(/[–—−]/g, "-").replace(/¢/g, "c").toLowerCase();
/** Words and nothing else. With a question mark or a symbol after it, a yes is not one. Takes flattened text. */
export const isPlain = (flat: string) => /^[a-z'\s.,!]*$/.test(flat);

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const [at, end] = [m.index, m.index + m[0].length];
    const { money, num, word, comma } = m.groups!;
    if (word) tokens.push({ kind: "word", w: word, raw: word, at, end });
    else if (comma) tokens.push({ kind: "comma", at, end });
    else if (money || num) {
      if (/\d(?:st|nd|rd|th|am|pm)\s?$/.test(m[0])) tokens.push({ kind: "when", at, end });
      else {
        const cents = m[0].includes("-") ? null : toCents(m[0].trim());
        // a plain number is counted in pennies, which is decided once it is known what else was said
        tokens.push({ kind: "amount", amount: cents ? { cents, currency: currencyIn(m[0]), as: /[$€£₦.]/.test(m[0].trim()) ? "dollars" : "plain" } : null, at, end });
      }
    } else tokens.push({ kind: "ask", at, end });
  }
  return withCurrencies(withNumberWords(tokens));
}

/** "twenty five" and "a hundred" */
function withNumberWords(tokens: Token[]): Token[] {
  const out: Token[] = [];
  const word = (i: number) => (tokens[i]?.kind === "word" ? (tokens[i] as { w: string }).w : "");
  for (let i = 0; i < tokens.length; ) {
    let n = 0, j = i;
    if (TENS.indexOf(word(j)) > 1) {
      n = TENS.indexOf(word(j++)) * 10;
      const unit = UNITS.indexOf(word(j));
      if (unit > 0 && unit < 10) { n += unit; j++; }
    } else if (UNITS.indexOf(word(j)) > 0) n = UNITS.indexOf(word(j++));
    else if (word(j) === "a" && /^(?:hundred|penny)$/.test(word(j + 1))) { n = 1; j++; }
    if (n && word(j) === "hundred") {
      n *= 100;
      j++;
      const k = word(j) === "and" ? j + 1 : j;
      const tens = TENS.indexOf(word(k)), units = UNITS.indexOf(word(tens > 1 ? k + 1 : k));
      if (tens > 1 || units > 0) {
        n += Math.max(0, tens) * 10 + Math.max(0, units);
        j = k + (tens > 1 ? 1 : 0) + (units > 0 ? 1 : 0);
      }
    }
    // "the last one" and "the two of them" are not amounts
    if (n && (n > 2 || word(j) in COINS || word(j) === "penny")) {
      out.push({ kind: "amount", amount: { cents: n * 100, currency: "USD", as: "plain" }, at: tokens[i].at, end: tokens[j - 1].end });
      i = j;
    } else out.push(tokens[i++]);
  }
  return out;
}

/** "20 euros", "50 cents", "5 pennies", and "at 5" or "in 2 days", which are times */
function withCurrencies(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], next = tokens[i + 1], prev = out.at(-1);
    const before = prev?.kind === "word" ? prev.w : "", after = next?.kind === "word" ? next.w : "";
    // "20 thousand" is not 20
    if (t.kind === "amount" && /^(?:hundred|thousand|grand|million|billion)$/.test(after)) { out.push({ ...t, amount: null, end: next.end }); i++; continue; }
    if (t.kind === "amount" && (before === "at" || (before === "in" && /^(min|hour|day|week|month|year)/.test(after)))) {
      out.push({ kind: "when", at: t.at, end: t.end });
    // Penny is a name too, so it is only money when there is one of them
    } else if (t.kind === "amount" && (after in COINS || (after === "penny" && t.amount?.cents === 100))) {
      const coin = after === "penny" ? "cents" : COINS[after];
      const amount = t.amount && (coin === "cents" ? (t.amount.cents % 100 ? null : { cents: t.amount.cents / 100, currency: "USD" as const }) : { ...t.amount, currency: coin, as: "dollars" as const });
      out.push({ kind: "amount", amount, at: t.at, end: next.end });
      i++;
    } else out.push(t);
  }
  return out;
}

// ---------- the whole text is a yes or a no ----------

const YES = ["yes", "yeah", "yea", "yep", "yup", "yh", "ye", "ya", "yah", "sure", "sure thing", "ok", "okay", "okey", "k", "kk", "fine", "alright", "aight",
  "confirm", "confirmed", "approve", "approved", "correct", "thats right", "that is right", "of course", "go", "go on", "go ahead", "go for it", "do it", "do that", "please do",
  "send", "send it", "send that", "send it now", "just send it", "just send", "pay it"];
const NO = ["no", "n", "nope", "nah", "na", "naa", "nay", "not now", "not yet", "not today", "later", "cancel", "cancel it", "cancel that", "cancel this", "stop", "stop it", "abort",
  "dont", "do not", "dont send", "dont send it", "dont send that", "do not send", "do not send it", "dont do it", "leave it", "leave that", "leave", "forget it", "forget that", "forget about it",
  "never mind", "nevermind", "nvm", "end", "end it", "end that", "end this", "scrap it", "scrap that", "skip it", "drop it", "changed my mind", "i changed my mind"];
const HOLD = ["wait", "wait a sec", "wait a minute", "hold on", "hold on a sec", "hang on", "hang on a sec", "one sec", "one second", "one minute", "one moment", "give me a sec", "give me a minute"];
const POLITE = ["please", "pls", "plz", "pocketpenny", "then", "thanks", "thank you", "thx", "ty", "now", "man", "mate", "actually", "but", "for now", "oh", "um", "hey"];

const PHRASES = [["yes", YES], ["no", NO], ["hold", HOLD], ["", POLITE]] as const;

/** Yes only if every word of the text is part of a yes. One word more and it is not. */
function answerIn(words: string[]): Reading["answer"] {
  const found = new Set<string>();
  for (let i = 0; i < words.length; ) {
    let best = 0, kind = "";
    for (const [k, list] of PHRASES)
      for (const phrase of list) {
        const p = phrase.split(" ");
        if (p.length > best && p.every((w, n) => words[i + n] === w)) [best, kind] = [p.length, k];
      }
    if (!best) return undefined;
    if (kind) found.add(kind);
    i += best;
  }
  // any doubt at all counts against sending
  return (["no", "hold", "yes"] as const).find((k) => found.has(k));
}

// ---------- questions ----------

/** Matched against tidied words with names turned into NAME, first match wins. */
const QUESTIONS: [Question, RegExp][] = [
  ["received", /\bwho (?:just )?(?:paid|sent) me\b|\b(?:NAME|he|she|they|anyone|someone) (?:pay|paid|send|sent|give|gave) me\b|\bwhat did i (?:get|receive)\b/],
  ["request", /\b(?:ask|request|charge|collect|remind)\b|\bowes?\b|\bget\b.*\bfrom\b|\bsplit (?:the|this|a) bill\b/],
  ["undo", /\bundo\b|\b(?:take|get|bring|pull) (?:it|that|my money|the money|this) back\b|\brefund\b|\breverse\b|\bwrong person\b/],
  ["limit", /\blimit\b|\bhow much (?:more )?(?:can|could|am) i\b.*\b(?:send|pay|spend|allowed)\b|\bleft to (?:send|spend)\b|\bcan i still (?:send|spend)\b/],
  ["history", /\bwho (?:did|have|has|do|d) (?:i|we)\b|\bwhod i\b|\bwhat (?:did|have) i (?:send|sent|spend|spent|pay|paid)\b|\bhow much (?:did|have) i (?:send|sent|spend|spent|pay|paid|give|gave)\b|\b(?:last|recent|past|my) payments?\b|\bhistory\b|\b(?:did|have) i (?:already )?(?:pay|paid|send|sent|give)\b|\bi (?:already |just )?(?:sent|paid|gave)\b/],
  ["rate", /\bhow much (?:will|would|does|do|is) (?:NAME|he|she|they) (?:get|getting|receive)\b|\brate\b|\bhow much is AMOUNT\b|\bAMOUNT in euros?\b(?!.*NAME)/],
  ["balance", /\bbalance\b|\bhow much (?:money |cash |dollars? )?(?:do |did |have |is |are )*(?:i|we|my)\b.*\b(?:have|got|get|left|remaining|account|wallet)\b|\bhow much (?:money |cash )?(?:is |do |have )*(?:left|remaining|there|in my)\b|\bwhats? (?:is )?left\b|\bwhat do i have\b|\bwhats in my\b|\bhow much i\b|\bdo i have (?:enough|money|any)\b/],
  ["landed", /\b(?:did|has|have)\b.*\b(?:get|got|gotten|receive|received|land|landed|arrive|arrived|gone|went|go|through|sent|send|there|paid|have)\b|\b(?:is|was|are)\b.*\b(?:landed|arrived|gone|through|sent|done|there)\b|^(?:sent|done|landed|received)(?: yet)?$|\b(?:NAME|she|he|they) (?:get|got|gets|have|has|received) (?:it|the money|paid)\b|\bwhere is (?:it|the money|my money)\b|\bwheres (?:it|the money|my money)\b/],
  ["waiting", /\bwhats? (?:is )?(?:still )?waiting\b|\bwhat was (?:that|it)\b|\bsay (?:that|it) again\b|\b(?:how much|who) (?:was|is) (?:that|it|this)\b|^(?:what|repeat|again|come again)$/],
  ["help", /^(?:help|help me|what can (?:you|u) do|how does (?:this|it) work|who are (?:you|u)|what is this|whats this|how do i (?:pay|send|do this|start).*|start)$/],
  ["hello", /^(?:hi|hello|hey|yo|good (?:morning|afternoon|evening)|hi there|hey there)$/],
  ["thanks", /^(?:thanks|thank (?:you|u)|thx|ty|cheers|thanks a lot|thank you so much|nice|great|cool|perfect|lovely)$/],
];

const LATER = /\bevery\b|\bmonthly\b|\bweekly\b|\bdaily\b/;
const LATER_OUTSIDE_NOTE = /\b(?:tomorrow|tonight|later|next (?:week|month|year)|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/;

// ---------- who gets what ----------

/** Turns a text into who, how much and what for, in the order it was written.
    A plain number is pennies, so whoever forgets to say which sends too little and never too much.
    It is dollars next to another amount that is, or with `dollars`: about something that was said in them. */
export function read(raw: string, people: Person[], dollars = false): Reading {
  const original = raw.slice(0, 300);
  // a thumb is a word here, padded so every position still matches the original
  const text = flatten(original.replace(/👍(?:\ud83c[\udffb-\udfff])?/gu, (m) => " k".padEnd(m.length)).replace(/👎/gu, " n"));
  const tokens = tokenize(text);
  const reading: Reading = {
    forwarded: /^\s*(?:fwd?|fw|forwarded(?: message)?)\b\s*:?|^\s*>|\bwrote:/.test(text),
    later: false, verb: false, tip: false, dollars: false, adds: false, drops: [], keeps: false, groups: [], unclear: false, others: [],
  };
  if (reading.forwarded) return reading;

  const words = tokens.flatMap((t) => (t.kind === "word" ? [tidy(t.w)] : t.kind === "amount" ? ["AMOUNT"] : []));
  // "sam's sister" is not Sam, but "make maya's 30" is still Maya
  const relation = tokens.findIndex((t, i) => t.kind === "word" && /'s$/.test(t.w) && whoIs(t.w, people) && isStrangeWord(tokens[i + 1]));
  const named = tokens.map((t, i) => (t.kind === "word" && i !== relation && (!ALSO_NAMES.has(t.w) || nameGoes(tokens, i)) ? whoIs(t.w, people) : undefined));
  const typed = tokens.flatMap((t) => (t.kind === "word" ? [plainWord(t.w)] : t.kind === "amount" ? ["AMOUNT"] : []));
  // a yes is only letters and plain punctuation: "yes?", "“yes”" and "yes ❌" are not one
  if (isPlain(text)) reading.answer = answerIn(typed);
  // a slip of the thumb may still stop a payment, but never send one
  const slipped = /\d/.test(text) ? undefined : answerIn(words);
  if (!reading.answer && (slipped === "no" || slipped === "hold")) reading.answer = slipped;
  if (reading.answer) return reading;

  const { notes, inNote } = findNotes(tokens, named);
  reading.dollars = tokens.some((t, i) => t.kind === "amount" && !inNote[i] && t.amount?.as === "dollars" && t.amount.currency === "USD");
  for (const t of tokens) if (t.kind === "amount" && t.amount) {
    const { as, ...amount } = t.amount;
    t.amount = as === "plain" && !dollars && !reading.dollars ? { ...amount, cents: amount.cents / 100 } : amount;
  }
  const outside = tokens.filter((_, i) => !inNote[i]);
  const plain = outside.flatMap((t) => {
    if (t.kind === "amount") return ["AMOUNT"];
    if (t.kind !== "word") return [];
    return [named[tokens.indexOf(t)] ? "NAME" : tidy(t.w)];
  });
  const line = plain.filter((w, i) => w !== "pocketpenny" && !(i === 0 && /^(?:hey|hi|hello|yo|ok|so|and)$/.test(w) && plain.length > 2)).join(" ");

  reading.later = LATER.test(words.join(" ")) || LATER_OUTSIDE_NOTE.test(line) || outside.some((t) => t.kind === "when");
  const asksPolitely = /^(?:please )?(?:can|could|will|would) (?:you|u|i|we)\b.*\b(?:send|pay|tip|give|transfer)\b/.test(line);
  if (!asksPolitely) reading.asks = QUESTIONS.find(([, re]) => re.test(line))?.[0];
  reading.verb = /\b(?:send|pay|tip|give|transfer|wire|shoot)\b/.test(line);
  reading.tip = /^(?:.*\b(?:you|u|please|to|and|lets) )?tip\b/.test(line);
  // "don't send maya 20" must never become a payment
  if (/\b(?:dont|do not|never)\b.*\b(?:send|pay|tip|give|transfer)\b/.test(line)) return { ...reading, asks: undefined, answer: "no" };

  reading.adds = /^(?:NAME (?:too|also|as well)|also|add|plus|and)\b|^(?:yes |yeah |ok |okay |yh )?(?:and|also|plus|add)\b|\btoo$|\bas well$/.test(words.length ? firstWords(tokens, named) : "");
  reading.keeps = /\b(?:just|only) NAME\b/.test(line);
  reading.scale = /\bdouble\b/.test(line) ? "double" : /\bhalf\b/.test(line) ? "half" : /AMOUNT more\b/.test(line) ? "more" : /AMOUNT less\b/.test(line) ? "less" : undefined;
  reading.share = /\b(?:each|apiece|per person)\b/.test(line) ? "each" : /\b(?:between|split|total|altogether|share|shared|in all)\b/.test(line) ? "total" : undefined;

  // people being taken off: "not sam", "remove sam", "without sam"
  outside.forEach((t, n) => {
    const who = named[tokens.indexOf(t)], before = outside[n - 1];
    if (who && before?.kind === "word" && /^(?:not|remove|without|drop)$/.test(tidy(before.w))) reading.drops.push(who);
  });

  if (relation >= 0 && !inNote[relation]) reading.stranger = original.slice(tokens[relation].at, tokens[relation + 1].end);
  collectGroups(reading, tokens, named, notes, inNote, original);
  return reading;
}

/** Between a word like send and the end, an amount, or the next person: "pay will 20", "20 to will", "maya and will". Or asked after: "did will get it". */
function nameGoes(tokens: Token[], i: number) {
  const before = tokens[i - 1], after = tokens[i + 1];
  if (after?.kind === "amount" || (before?.kind === "word" && /^(?:did|has|is|was)$/.test(before.w))) return true;
  return (!before || before.kind === "comma" || (before.kind === "word" && /^(?:send|pay|tip|give|to|and|not|just|only|meant)$/.test(tidy(before.w))))
    && (!after || after.kind === "comma" || (after.kind === "word" && /^(?:and|for|each|too|instead|please|pls)$/.test(after.w)));
}

const isStrangeWord = (t?: Token) => t?.kind === "word" && !isKnown(t.w);

const firstWords = (tokens: Token[], named: (Person | undefined)[]) =>
  tokens.flatMap((t, i) => (t.kind === "word" ? [named[i] ? "NAME" : tidy(t.w)] : t.kind === "amount" ? ["AMOUNT"] : [])).join(" ");

const NOTE_WORD = /^(?:for|because|cos|cuz|coz)$/;

/** A note runs from "for" to the end, or to the next person who is getting something. */
function findNotes(tokens: Token[], named: (Person | undefined)[]) {
  const inNote = tokens.map(() => false);
  const notes = new Map<number, [number, number]>();
  const word = (i: number) => (tokens[i]?.kind === "word" ? tidy((tokens[i] as { w: string }).w) : "");
  const possessive = (i: number) => /'s$/.test((tokens[i] as { raw?: string })?.raw ?? "");
  let someone = false, amount = false;

  for (let i = 0; i < tokens.length; i++) {
    someone ||= !!named[i];
    amount ||= tokens[i].kind === "amount";
    if (!NOTE_WORD.test(word(i))) continue;
    let from = i + 1;
    if (word(from) === "of") from++;
    const target = /^(?:my|the)$/.test(word(from)) ? from + 1 : from;
    // "20 for maya": that is who, not what for
    if (word(i) === "for" && !someone && named[target] && !possessive(target)) continue;
    // "make it 10 for each", "20 for me", "for now"
    if (/^(?:each|both|them|me|now|him|her|us|real)$/.test(word(from))) continue;
    if (!amount && tokens[from]?.kind === "amount" && !tokens[from + 1]) continue;
    let to = from;
    while (to < tokens.length && !startsAnother(to)) to++;
    if (to === from) continue;
    for (let n = i; n < to; n++) inNote[n] = true;
    notes.set(i, [from, to]);
    i = to - 1;
  }
  return { notes, inNote };

  /** "... and sam 5", "... and 5 to sam", "... and send sam 5" */
  function startsAnother(i: number) {
    if (word(i) !== "and" && word(i) !== "also" && word(i) !== "plus" && tokens[i].kind !== "comma") return false;
    let n = i + 1;
    while (/^(?:and|also|then|send|pay|tip|give|my|to)$/.test(word(n))) n++;
    if (named[n]) return tokens[n + 1]?.kind === "amount";
    return tokens[n]?.kind === "amount" && (!!named[n + 1] || (word(n + 1) === "to" && !!named[n + 2]));
  }
}

function collectGroups(
  r: Reading, tokens: Token[], named: (Person | undefined)[],
  notes: Map<number, [number, number]>, inNote: boolean[], original: string,
) {
  let group: Group & { amountFirst?: boolean } = { who: [] };
  const groups = [group];
  const start = () => groups.push((group = { who: [] }));

  tokens.forEach((t, i) => {
    const note = notes.get(i);
    if (note) group.note ??= cleanNote(original.slice(tokens[note[0]].at, tokens[note[1] - 1].end));
    if (inNote[i]) return;
    const who = named[i];
    if (who) {
      if (r.drops.includes(who)) return;
      if (group.amount && group.who.length) start();
      if (!group.who.includes(who)) group.who.push(who);
    } else if (t.kind === "amount") {
      // "15 not 20", "15 instead of 20", "from 20 to 15"
      const before = tokens[i - 1]?.kind === "word" ? tidy((tokens[i - 1] as { w: string }).w) : "";
      if (before === "not" || before === "from" || before === "of") return;
      if (!t.amount) { r.unclear = true; return; }
      if (group.amount && group.who.length) start();
      // "send maya 20 30": two numbers and no way to choose
      else if (group.amount) { r.unclear = true; return; }
      group.amountFirst = !group.who.length;
      group.amount = t.amount;
    } else if (t.kind === "word") {
      const before = tokens[i - 1];
      r.others.push({ word: t.raw, after: tokens.slice(0, i).some((x) => x.kind === "amount"), to: before?.kind === "word" && before.w === "to" });
      if (!r.stranger && couldBeName(tokens, i, r)) r.stranger = t.raw;
    }
  });

  // "10 to dad and sam" gives both of them the 10
  for (let i = groups.length - 1; i > 0; i--) {
    const [prev, g] = [groups[i - 1], groups[i]];
    if (!g.amount && prev.amountFirst) { prev.who.push(...g.who); prev.note ??= g.note; groups.splice(i, 1); }
  }
  // two people left with one amount after it twice: "maya 20 30"
  if (groups.length > 1 && groups.some((g) => g.amount && !g.who.length)) {
    r.unclear = true;
    groups.splice(0, groups.length, { who: groups.flatMap((g) => g.who), note: groups.find((g) => g.note)?.note });
  }
  const notesGiven = groups.filter((g) => g.note);
  if (groups.length > 1 && notesGiven.length === 1 && groups.at(-1)!.note) for (const g of groups) g.note ??= notesGiven[0].note;
  if (r.unclear && groups.length === 1) groups[0].amount = undefined;
  r.groups = groups.filter((g) => g.who.length || g.amount || g.note).map(({ who, amount, note }) => ({ who, amount, note }));
}

/** A word where a name should be: right after "send" or "to", and not one we know. */
function couldBeName(tokens: Token[], i: number, r: Reading) {
  const t = tokens[i] as { w: string };
  if (isKnown(t.w) || t.w.length < 2) return false;
  let p = i - 1;
  while (p >= 0 && tokens[p].kind === "word" && /^(?:my|the)$/.test((tokens[p] as { w: string }).w)) p--;
  const before = tokens[p], after = tokens[i + 1];
  if (!before) return tokens.length === 1;
  if (after?.kind === "word" && !/^(?:and|for|each|please|too|instead|a|because)$/.test(tidy(after.w))) return false;
  if (before.kind !== "word") return false;
  // "send flowers to maya": flowers are not a person
  if (tidy(before.w) !== "to" && tokens.slice(i).some((x, n, rest) => x.kind === "word" && tidy(x.w) === "to" && rest[n + 1]?.kind === "word")) return false;
  return /^(?:send|pay|tip|give|transfer|wire|shoot|to|and|not|meant)$/.test(tidy(before.w)) && (r.verb || tidy(before.w) === "to" || tidy(before.w) === "meant");
}

/** Anything a phone might turn into a link: a slash, or a dot of any alphabet with something on both sides. "3.5" and "a.m." are not. */
function couldBeLink(word: string): boolean {
  const w = word.normalize("NFKC").replace(/[。․‧・]/g, ".");
  if (/[/\\]{2}|[\p{L}\p{N}][/\\]\S*\.|\.\S*[/\\]/u.test(w)) return true;
  if (!/[\p{L}\p{M}\p{N}_-]\.[\p{L}\p{N}]/u.test(w)) return false;
  const plain = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return !/^(?:\p{L}(?:\.\p{L})+|\d+\.\d+\p{L}{0,2})$/u.test(plain);
}

/** What a payment was for, as the other person may see it. */
export function cleanNote(s: string): string | undefined {
  const note = s
    // one line of plain words: it is shown to someone else, so no links, no hidden characters, no second sentence
    .replace(/[\p{C}\s]+/gu, " ")
    .replace(/[.!?:](?:\s.*)$/, "")
    .replace(/\S+/g, (word) => (couldBeLink(word) ? "" : word))
    .replace(/[\s.!?,]+$/, "")
    .replace(/[\s,]+(?:not|instead of|rather than|every|each)\s+.*$/i, "")
    .replace(/(?:[\s,]+(?:please|pls|plz|thanks|thank you|thx|pocketpenny|instead|ok|okay|each|now))+$/i, "")
    .replace(/[\s.!?,]+$/, "")
    .trim();
  // shouting is for us, not for whoever reads the note
  return note ? (/\p{Ll}/u.test(note) ? note : note.toLowerCase()).slice(0, 80) : undefined;
}
