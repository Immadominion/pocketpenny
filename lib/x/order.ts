/* Reads a post that calls us. A post is the order and the yes in one, and everybody can
   see it, so it is read far more strictly than a chat: one person, one amount, and not a
   word that is not understood. What the app itself put in front of a reply does not count,
   only what they typed. Anything else pays nobody. */

import { tagOf } from "../looks.ts";
import type { Cents } from "../money.ts";

export type Who = { id: string; name: string };
/** A post, as much of it as we look at. */
export type Post = {
  id: string;
  /** what it was before it was edited, itself included, oldest first. Undefined: X did not say. */
  was?: string[];
  by: Who; at: number;
  text: string;
  /** where the words they typed begin, in letters. Undefined: X did not say. */
  from?: number;
  /** links that only stand for a picture, or for the post this one quotes */
  tails: string[];
  /** whoever is named in it, as X itself knows them */
  named: Who[];
  /** whose post it answers */
  under?: string;
};
/** Without an amount it is a tip, or just "pay @leo": their usual. */
export type Order = { to: Who; cents?: Cents; note?: string };
/** `no`: it was meant for us, and cannot be done. "how": it is not clear. */
export type Read = { order: Order } | { no: "how" | "who" | "amount" | "many" | "us" | "you" | "nobody"; name?: string } | { stop: boolean };

const MOST_NOTE = 60;
/** What it was for is a few plain words. A number or a comma in there could be the rest of an order. */
const NOTE = /^(?=.*[\p{L}\p{Extended_Pictographic}])(?:[\p{L}\p{M}'’& \-]|\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D])+$/u;
/** Any of these in it may mean something else than "send it now". */
const TURNS = new Set("not no nope nah never dont cant wont didnt isnt shouldnt wouldnt nvm nevermind mind cancel cancelled stop undo forget ignore wait hold jk joke joking kidding sike psych example instead actually maybe but or then if when unless until till after before once only every each per next later tomorrow tonight monday tuesday wednesday thursday friday saturday sunday week month to".split(" "));
const NO = /[❌❎🚫⛔🛑🙅👎✋🤚]/u;
const LEAD = /^(?:(?:hey|hi|yo|please|pls|plz)[\s,]+)*/i, VERB = /^(?:send|pay|tip|give)\b/i;
const COURTESY = /[\s,]+(?:please|pls|plz|thanks|thank you|thx|ty)$/i;
/** What may stand behind the last word without meaning anything. */
const TRIM = /(?:[\s.!]|\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D])+$/u;
const AT = "@(\\w{1,15})", NUMBER = "(\\d{1,6}(?:\\.\\d{1,2})?|\\.\\d{1,2})";
const AMOUNT = `\\$ ?${NUMBER}|${NUMBER} ?(?:dollars?|bucks?|usd)|(\\d{1,6}) ?(?:cents?|c|¢|p|pennies|pennys|penny)|(an? (?:dollar|buck|penny|cent))|${NUMBER}`;
const THEM = "him|her|them";
const whole = (s: string) => new RegExp(`^(?:${s})$`, "i");
/** [who, amount...] or [amount..., who]. Without a who it is whoever they answered. */
const WHO_FIRST = whole(`${AT} (?:${AMOUNT})`), AMOUNT_FIRST = whole(`(?:${AMOUNT}) (?:to )?${AT}`);
const ANSWER = whole(`(?:(?:${THEM}) )?(?:${AMOUNT})`), ANSWER_TO = whole(`(?:${AMOUNT}) to (?:${THEM})`);
/** Somebody, and no amount. */
const ONLY_WHO = whole(`${AT}|${THEM}`), MANY = whole(`${AT}(?:(?:,| and| &|,? and)? ${AT})+(?: .*)?`);

/** A plain number is pennies, so whoever forgets to say which sends too little and never too much. With a point in it, it is dollars. */
function centsIn([dollars, words, cents, one, bare]: (string | undefined)[]): Cents | undefined {
  if (bare) return bare.includes(".") ? Math.round(Number(bare) * 100) : Number(bare);
  if (one) return /dollar|buck/i.test(one) ? 100 : 1;
  return cents ? Number(cents) : Math.round(Number(dollars ?? words) * 100);
}
const plain = (s: string) => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Null: it is none of our business. */
export function readPost(p: Post, us: Who): Read | null {
  // in a reply, X puts names in front. Without knowing where theirs begin, nothing in it is an order
  if (p.under && p.from == null) return null;
  let words = plain([...p.text].slice(p.from ?? 0).join(""));
  for (const t of p.tails) if (words.trimEnd().endsWith(t)) words = words.trimEnd().slice(0, -t.length);
  words = words.replace(/[ \t\u00A0]+/g, " ").trim();
  const called = /^@(\w{1,15})(?!\w)[\s,:]*/.exec(words);
  if (!called || !same(called[1], us.name)) {
    // "tip @leo @heypocketpenny" is said to us, too. Our name can end any sentence, so all of it has to be an order
    const end = /[\s,]+@(\w{1,15})[\s.!]*$/.exec(words);
    if (called || !end || !same(end[1], us.name) || !VERB.test(words)) return null;
    const r = readPost({ ...p, text: `@${us.name} ${words.slice(0, end.index)}`, from: 0, tails: [] }, us);
    return r && "order" in r && new RegExp(`@\\w|\\b(?:${THEM})\\b`, "i").test(words.slice(0, end.index)) ? r : null;
  }
  words = words.slice(called[0].length).replace(LEAD, "");
  const bare = words.replace(TRIM, "");
  if (/^(?:stop|start)$/i.test(bare)) return { stop: /^stop$/i.test(bare) };
  const verb = VERB.exec(words);
  if (!verb) return null;
  if (NO.test(words)) return { no: "how" };

  let rest = words.slice(verb[0].length).trim(), note: string | undefined;
  const why = /^(?:(.*?) )?for (.+)$/s.exec(rest);
  if (why) {
    rest = why[1] ?? "";
    note = why[2].replace(/[\s.!]+$/, "").replace(COURTESY, "").trim();
    // a second sentence may take the first one back
    if (note.length > MOST_NOTE || !NOTE.test(note) || note.toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{M}]+/u).some((w) => TURNS.has(w))) return { no: "how" };
  } else rest = rest.replace(TRIM, "").replace(COURTESY, "").replace(TRIM, "");
  const tip = /^tip$/i.test(verb[0]);
  if (!rest && !(tip && p.under)) return { no: p.under ? "amount" : "who" };
  // "pay @leo for lunch" forgot how much. "tip @leo for the thread" did not
  const only = rest ? ONLY_WHO.exec(rest) : [], usual = !!only && (tip || !note);
  if (only && !usual) return { no: "amount" };
  if (!only && MANY.test(rest)) return { no: "many" };

  let name: string | undefined, amount: (string | undefined)[] = [];
  const a = WHO_FIRST.exec(rest), b = a ? null : AMOUNT_FIRST.exec(rest), c = a ?? b ? null : ANSWER.exec(rest) ?? ANSWER_TO.exec(rest);
  if (only) name = only[1]; else if (a) { name = a[1]; amount = a.slice(2, 7); } else if (b) { name = b[6]; amount = b.slice(1, 6); } else if (c) amount = c.slice(1, 6); else return { no: "how" };
  // "for leo" under somebody else's post is a person. "for the thread" and "for lunch" are reasons
  if (!name && note && !isReason(note)) return { no: "how" };
  const cents = usual ? undefined : centsIn(amount);
  if (!usual && !cents) return { no: "amount" };

  const to = name ? p.named.find((w) => same(w.name, name!)) : p.under ? p.named.find((w) => w.id === p.under) : undefined;
  // X links every name somebody has, so one it left alone is nobody's
  if (!to) return name ? { no: same(name, us.name) ? "us" : "nobody", name } : p.under === p.by.id ? { no: "you" } : { no: "who" };
  if (to.id === us.id) return { no: "us" };
  if (to.id === p.by.id) return { no: "you" };
  return { order: { to, ...(cents ? { cents } : {}), ...(note ? { note } : {}) } };
}

const isReason = (note: string) => !/\bto\b/i.test(note) && (/^(?:the|this|that|your|being|making)\b/i.test(note) || (/^(?!bill$)[a-z]+$/i.test(note) && tagOf(note) !== "other"));

// ---------- as X writes it ----------

const ID = /^\d{1,19}$/;
const str = (v: unknown) => (typeof v === "string" ? v : undefined);
/** One post out of an answer of X's. Null when what we need is not all there. X is changing what it calls some of this, so both names count. */
export function postIn(o: unknown, people: Map<string, string> = new Map()): Post | null {
  const p = (o ?? {}) as Record<string, any>, id = str(p.id), by = str(p.author_id), text = str(p.text), at = Date.parse(str(p.created_at) ?? "");
  if (!id || !ID.test(id) || !by || !ID.test(by) || text == null || !Number.isFinite(at)) return null;
  const was = [p.edit_history_post_ids, p.edit_history_tweet_ids].find(Array.isArray)?.filter((x: unknown) => typeof x === "string" && ID.test(x)) as string[] | undefined;
  const from = Array.isArray(p.display_text_range) && Number.isSafeInteger(p.display_text_range[0]) && p.display_text_range[0] >= 0 ? (p.display_text_range[0] as number) : undefined;
  const marks = (what: string) => (Array.isArray(p.entities?.[what]) ? (p.entities[what] as Record<string, unknown>[]) : []);
  const named = marks("mentions").flatMap((m) => { const who = str(m?.id), name = str(m?.username); return who && ID.test(who) && name && /^\w{1,15}$/.test(name) ? [{ id: who, name }] : []; });
  const tails = marks("urls").flatMap((u) => { const url = str(u?.url), full = str(u?.expanded_url) ?? ""; return url && (u?.media_key || /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/\w+\/status\/\d+/.test(full)) ? [url] : []; });
  const under = str(p.in_reply_to_user_id);
  if (under && people.has(under) && !named.some((n) => n.id === under)) named.push({ id: under, name: people.get(under)! });
  return {
    id, by: { id: by, name: people.get(by) ?? "" }, at, text, tails, named,
    ...(was?.length ? { was: [...new Set(was)].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)) } : {}), ...(from != null ? { from } : {}), ...(under ? { under } : {}),
  };
}
