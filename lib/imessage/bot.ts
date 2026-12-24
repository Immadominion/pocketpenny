/* Penny on iMessage. What is the same in every chat app is in lib/chat/chats.ts. This
   part knows what a text there looks like, and what can go wrong with one.

   There is nothing to press in a text, so a yes is typed. It approves a payment only if
   - it came as an iMessage. An SMS can be sent in anybody's name, so nothing at all is
     done with one;
   - it came after the last read-back in that chat, by both clocks: when they sent it,
     and when it got here;
   - that read-back did go out, and nothing they sent in between is still on its way here;
   - it answers no other text, when they used iMessage's own reply.
   In any other case Penny reads the payment back once more.

   A forwarded iMessage looks like one they typed, so here a yes they forward to Penny is
   a yes. Only the person holding the phone can do that. */

import { flatten, isPlain, read } from "../brain/read.ts";
import { createChats, type Chat, type Said, type Way } from "../chat/chats.ts";
import type { Demo } from "../demo/demo.ts";
import type { Keep } from "../keep.ts";
import { PEOPLE } from "../people.ts";
import { SendblueSaid, type Api } from "./api.ts";
import { lock, nameFor, sender, unlock } from "./sender.ts";

/** What we use of a text, once it is known to be for Penny. */
type Text = { who: string; handle: string; text: string; sent: number; imessage: boolean; to?: string };
/** A text as it is written down. What it said is gone as soon as it has been dealt with. */
type Written = { chat: string; sent: number; at: number; text?: string; to?: string; done?: true };
/** A text of ours. Its words are only kept until it is known to have gone out. "owed" waits for them to text again. */
type Ours = { handle?: string; text?: string; money?: boolean; again?: true; owed?: true };

const DAY = 24 * 3_600_000, HOUR = 3_600_000;
/** Nobody has read a text sooner than this after it was sent. It also makes up for two clocks that differ a little. */
const READING = 1_000;
/** until a text that was not taken is tried again */
const OWED = 20_000;
/** people told in a minute that SMS does nothing. Anybody can send one in anybody's name, and each answer goes to that name. */
const SMS_A_MINUTE = 20;
/** when to look whether a text went out */
const WAITS = [15_000, 60_000, 5 * 60_000];
const SMS = "SMS can be faked, so I only act on iMessage. Turn it on and send that again.";
/** what a heart or a thumb on a text looks like, where it is not marked as one */
const REACTION = /^(?:liked|loved|disliked|laughed at|emphasi[sz]ed|questioned|reacted .{1,12} to|removed an? .{1,20} from) [“"]/i;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** What Sendblue tells about a text, as ours, or nothing when it is not a person texting Penny alone. */
export function parse(b: unknown, ours: string): Text | null {
  if (!b || typeof b !== "object") return null;
  const m = b as Record<string, unknown>, who = sender(m.from_number), handle = str(m.message_handle);
  if (m.is_outbound || (m.status && m.status !== "RECEIVED") || !who || who === ours || !handle || handle.length > 200) return null;
  // a group, whichever way it shows
  if (m.group_id || m.message_type === "group" || (Array.isArray(m.participants) && m.participants.length > 2)) return null;
  const line = sender(m.sendblue_number) ?? sender(m.to_number);
  if (line && line !== ours) return null;
  const text = str(m.content).trim();
  if (m.is_reaction || REACTION.test(text)) return null;
  const to = str((m.reply_to as { message_handle?: unknown } | null)?.message_handle);
  return {
    who, handle, imessage: str(m.service).toLowerCase() === "imessage",
    // a picture may have words with it, but Penny has not seen the picture
    // and anything too long is only answered with that, so the rest of it is not kept
    text: m.media_url ? "" : text.slice(0, 301),
    // without a date it could be from any time, so then it is an old one
    sent: Date.parse(str(m.date_sent)) || 0,
    ...(to ? { to } : {}),
  };
}

/** `ours` is Penny's number, `app` is where the app lives and `site` its address, once a phone can open them. */
export function createBot(demo: Demo, api: Api, keep: Keep, { ours, app, site, waits = WAITS, look = 700 }: { ours: string; app?: string; site?: string; waits?: number[]; look?: number }) {
  const TEXT = "imessage text", OURS = "imessage sent", NUMBER = "imessage number", last = new Map<string, number>();
  // only our own words: anything else could quote a number
  const why = (e: unknown) => (e instanceof SendblueSaid ? e.message : e instanceof Error ? e.name : "failed");
  const oops = (e: unknown) => console.error("penny on imessage:", why(e));

  const way: Way<string> = {
    via: "imessage", app: "iMessage", from: "im",
    owns: (id) => typeof id === "string",
    async send(chat, words, { link, again, money } = {}) {
      const box = keep.get<{ box: string }>(NUMBER, chat);
      if (!box) throw new SendblueSaid(0, "send: nobody to send it to", true);
      const text = link ? `${words}\n${short(link.url)}` : words, handle = await api.send(unlock(box.box), text);
      // time is the only thing both sides of a chat share, so a text's place is when it was sent
      const place = Math.max(Date.now() + READING, (last.get(chat) ?? 0) + 1);
      last.set(chat, place);
      keep.put(OURS, `${chat} ${place}`, { handle, ...(handle ? { text } : {}), money, again } satisfies Ours);
      if (handle) later(chat, place);
      return place;
    },
    final: (e) => (e instanceof SendblueSaid ? e.final : false),
    why,
    async typing(chat) {
      const box = keep.get<{ box: string }>(NUMBER, chat);
      if (box) await api.typing(unlock(box.box));
    },
    counts: (chat, place, m) => counts(chat, place, m).catch((e) => { oops(e); return false; }),
    mine(text) {
      const flat = flatten(text);
      // it puts somebody's money in this chat, so it is read as strictly as a yes to a payment
      if (/^\W*(?:yes\W+)?(?:it\W?s |it is )?mine\W*$/.test(flat)) return isPlain(flat) || "unsure";
      if (/^\W*(?:it\W?s )?not mine\W*$/i.test(text) || read(text, PEOPLE).answer === "no") return false;
    },
    isItYours: "Is it yours? Then text: it's mine",
    notByYes: "For that one, text: it's mine",
    forget(chat) {
      if (keep.all<Written>(TEXT).some(([, t]) => t.chat === chat && !t.done)) return;
      keep.drop(NUMBER, chat);
      for (const [id] of keep.all(OURS)) if (id.startsWith(`${chat} `)) keep.drop(OURS, id);
    },
  };
  const chats = createChats<string>(demo, keep, way, { app, kind: "imessage chat" });

  /** A receipt opens through our own address, so what is under a text is Penny's. */
  function short(url: string) {
    const tx = /\/tx\/([0-9a-f]{64})$/.exec(url)?.[1];
    return site && tx ? `${site}/receipt/${tx}` : url;
  }

  // ---------- did it arrive ----------

  function later(chat: string, place: number, n = 0) {
    setTimeout(() => void arrived(chat, place, n).catch(oops), waits[n]).unref();
  }
  /** Sendblue takes a text first and sends it after, so whether it went has to be asked. A lost one goes once more. */
  async function arrived(chat: string, place: number, n: number) {
    const id = `${chat} ${place}`, sent = keep.get<Ours>(OURS, id);
    if (!sent?.text || !sent.handle || sent.owed) return;
    const fate = await api.fate(sent.handle).catch(() => "going" as const);
    if (fate === "going" && n + 1 < waits.length) return later(chat, place, n + 1);
    if (fate === "lost") console.error(`penny on imessage: a text did not arrive${sent.again ? ", twice" : ""}.`);
    if (fate === "lost" && !sent.again) return onceMore(chat, place, sent);
    keep.put(OURS, id, (fate === "hushed" ? { ...sent, owed: true } : { handle: sent.handle }) satisfies Ours);
  }
  /** Its words are let go only when it has been taken, or never will be. */
  async function onceMore(chat: string, place: number, sent: Ours) {
    const id = `${chat} ${place}`, settled = await chats.lost(chat, place, sent.text!, sent.money);
    if (settled === true) return keep.put(OURS, id, { handle: sent.handle } satisfies Ours);
    if (settled === "hushed") return keep.put(OURS, id, { ...sent, owed: true } satisfies Ours);
    setTimeout(() => void onceMore(chat, place, sent).catch(oops), OWED).unref();
  }
  /** They text again, so what could not be said to them may go now. */
  async function back(chat: string) {
    for (const [id, sent] of oursTo(chat)) if (sent.owed) await onceMore(chat, placeOf(id), sent);
  }
  const placeOf = (id: string) => Number(id.split(" ")[1]);
  const oursTo = (chat: string) => keep.all<Ours>(OURS).filter(([id]) => id.startsWith(`${chat} `)).sort(([a], [b]) => placeOf(a) - placeOf(b));

  async function counts(chat: string, place: number, m: Said): Promise<boolean> {
    const sent = keep.get<Ours>(OURS, `${chat} ${place}`);
    if (!sent || (m.to && m.to !== sent.handle)) return false;
    // an answer to that very text says that they have it
    for (let n = 0; sent.handle && m.to !== sent.handle; n++) {
      const fate = await api.fate(sent.handle);
      if (fate === "lost" || fate === "hushed") return false;
      if (fate !== "going") break;
      if (n === 3) return false;
      await pause(look);
    }
    // an older question that is still on its way would land under this one, and the yes be to that
    const before = oursTo(chat).filter(([id, o]) => placeOf(id) < place && o.text && o.handle && !o.owed);
    if ((await Promise.all(before.map(([, o]) => api.fate(o.handle!)))).includes("going")) return false;
    // "make it 10", then yes, and only the yes got here so far
    const rows = await api.since(place - 5 * READING);
    return !rows?.some((row) => { const t = parse(row, ours); return t?.imessage && nameFor(t.who) === chat && t.sent < m.at && !known(t); });
  }

  // ---------- what comes in ----------

  /** Whether we have this one, also when it goes by another handle in the list of texts. */
  const known = (t: Text) => {
    const chat = nameFor(t.who);
    return keep.get(TEXT, t.handle) != null || keep.all<Written>(TEXT).some(([, w]) => w.chat === chat && w.sent === t.sent);
  };

  function write(t: Text): Promise<void> {
    if (!t.imessage) return bySms(t.who);
    const chat = nameFor(t.who), { handle, text, sent, to } = t;
    if (!keep.get(NUMBER, chat)) keep.put(NUMBER, chat, { box: lock(t.who) });
    keep.put(TEXT, handle, { chat, sent, at: Date.now(), text, to } satisfies Written);
    return deal(handle);
  }

  /** Doing this twice, because we were stopped in between, can only make Penny ask again. */
  async function deal(handle: string) {
    const { chat, sent, at, text = "", to } = keep.get<Written>(TEXT, handle)!;
    void back(chat).catch(oops);
    await chats.take(chat, (c) => chats.hear(c, { place: Math.min(sent, at), at: sent, text, name: "", own: true, to, does: does(c, text) }));
    keep.put(TEXT, handle, { chat, sent, at, done: true } satisfies Written);
  }

  const told = new Map<string, number>();
  /** Nothing of it is written down, and it touches no chat, so nobody can wear out somebody else's with SMS in their name. */
  async function bySms(who: string) {
    const now = Date.now(), name = nameFor(who);
    for (const [id, at] of told) if (now - at >= 60_000) told.delete(id);
    if (told.has(name) || told.size >= SMS_A_MINUTE) return;
    told.set(name, now);
    await api.send(who, SMS).catch(oops);
  }

  function does(c: Chat<string>, text: string): Said["does"] {
    const word = text.toLowerCase().replace(/[.!\s]+$/, "");
    if (word === "start over" || word === "/new") return "new";
    for (const w of ["start", "help", "unlink"] as const) if (word === w || word === `/${w}`) return w;
    // there is no start button, so the first thing somebody says is a hello, unless they want something
    const r = read(text, PEOPLE);
    if (!chats.where(c) && !r.groups.length && !r.unclear) return "start";
  }

  let tidied = 0;
  function tidy() {
    if (Date.now() - tidied < HOUR) return;
    tidied = Date.now();
    demo.sweep();
    const recent = new Set<string>();
    for (const [id, t] of keep.all<Written>(TEXT)) if (Date.now() - t.at < DAY) recent.add(t.chat); else if (t.done) keep.drop(TEXT, id);
    for (const [id] of keep.all(OURS)) if (Date.now() - Number(id.split(" ")[1]) > DAY) keep.drop(OURS, id);
    // a number goes when its account has gone
    for (const [chat] of keep.all(NUMBER)) if (!recent.has(chat)) chats.gone(chats.chatOf(chat));
  }
  // also when nobody texts anymore
  setInterval(tidy, HOUR + 1_000).unref();

  chats.wake();
  for (const [handle] of keep.all<Written>(TEXT).filter(([, t]) => !t.done).sort(([, a], [, b]) => a.sent - b.sent)) void deal(handle).catch(oops);
  for (const [id, sent] of keep.all<Ours>(OURS)) if (sent.text) later(id.split(" ")[0], placeOf(id));

  return {
    /** Is on disk when this returns. What it says is dealt with after, and the promise settles then. */
    receive(b: unknown): Promise<void> {
      tidy();
      const t = parse(b, ours);
      return t && !keep.get(TEXT, t.handle) ? write(t) : Promise.resolve();
    },
    /** Texts that came while nobody was here. Sendblue may have given up on telling us. */
    async catchUp() {
      const rows = (await api.since(Date.now() - HOUR)) ?? [];
      for (const t of rows.map((row) => parse(row, ours)).filter((t) => t != null).sort((a, b) => a.sent - b.sent)) if (!known(t)) void write(t).catch(oops);
    },
    /** For tests: until nothing is left to do. */
    quiet: async () => { do await pause(1); while (chats.busy()); },
  };
}
