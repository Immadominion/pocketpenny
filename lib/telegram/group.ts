/* Pocketpenny in a group. Everybody pays from the account their own private chat is
   linked to, and gets paid into theirs.

   What it keeps to here:
   - Only the person who asked can approve, by tapping Yes or by typing it as a
     reply to that read-back. Everybody else's tap gets a notice only they see.
   - It pays an account Telegram names: whose message was replied to, who was
     picked after an @, or whose @username it is right now. A name alone is enough
     only for somebody this sender has paid before, when nobody else here has it.
   - Nothing that says what somebody has, or may still send, is said here.
     It goes to their own chat.
   - If either of them has no account yet, nothing waits for a yes. Once they do,
     the payment is read back for the first time.
   - It gets commands and replies to its own messages, never the group's talk. */

import { randomUUID } from "node:crypto";
import type { Sent } from "../brain/types.ts";
import { read } from "../brain/read.ts";
import { isPlain, whoIs } from "../brain/words.ts";
import { isBusy, type Accounts, type Member } from "../accounts/accounts.ts";
import type { Keep } from "../keep.ts";
import { usual } from "../brain/brain.ts";
import { both, count, usd, type Cents } from "../money.ts";
import type { Person } from "../people.ts";
import { TelegramSaid, type Api } from "./api.ts";
import type { Entity, Message, Update, Who } from "./bot.ts";

type To = {
  /** missing when it is a @username we have not met */
  id?: number;
  name: string; full?: string; username?: string; bot?: boolean;
  /** "here": Telegram put this very person in the sender's message. The other two are looked up, and checked. */
  by: "here" | "username" | "name";
};
/** One payment somebody asked for, from the first words to how it ended. */
type Order = {
  /** names the payment for good, so the same one can never go twice */
  id: string;
  by: number; from: string;
  to?: To; cents?: Cents; note?: string;
  step: /** something is missing */ "asking" | /** one of them has no account yet */ "opening" | /** read back */ "waiting" | "going";
  at: number;
  /** the sender's message, and ours under it */
  reply: number; message: number; thread?: number;
  /** what our message says now */
  text: string;
  /** the account it was read back from */
  account?: string;
  /** they said it in dollars, so a plain number about it is dollars, too */
  dollars?: true;
};
type Kept = { id: number; orders: Order[] };
type Group = Kept & {
  /** everything in a group happens one after another, so two taps at once are not */
  work: Promise<void>; queued: number;
  /** when we last spoke, and last said hello or sorry */
  said: number[]; hello: number; sorry: number;
  clock?: NodeJS.Timeout;
};
type Tap = NonNullable<Update["callback_query"]>;

/** a read-back or a question nobody answered in this long is over */
export const GOOD_FOR = 10 * 60_000;
const A_DAY = 24 * 3_600_000;
const LATE = 5 * 60;
/** Telegram allows a bot 20 messages a minute in a group. The rest is for how payments end. */
const A_MINUTE = 14;
/** texts, and taps, a minute from one person, in all groups together. Texts make us speak, so there are fewer of those. */
const TEXTS = 8, TAPS = 20;
const MOST = 100;
/** invitations one person can have open in a group */
const INVITES = 3;
const AWAY = "I was away for a bit. Say that again?";
const SLOW = "Slow down a little. Try me again in a minute.";
const OLD = "That one's old, so I left it.";
const HELLO = "Hi, I'm Pocketpenny. Reply to someone with /tip and they get your usual, or with /pay 10 and they get 10 pennies. 100 pennies make a dollar.";
/** Stand in for the people Telegram marked, while the words around them are read. */
const NAMES = ["quillova", "brimzeth", "dorvanik"];
const ABOUT_THEM = ["balance", "limit", "history", "received"];
/** What people write around an amount that is nobody's name. "Will" and "An" are not here on purpose. */
const AROUND = new Set(`pay send give transfer to a the me it that this is tip make change actually just only no not nah wait sorry instead please pls plz now
  him her them they you u your my share about around back also ok okay yes yeah oh and but so mate man bro sis`.split(/\s+/));

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const plain = (s = "") => s.replace(/[^\p{L}\p{M}\p{N} '’-]/gu, "").trim();
export const firstName = (w: Who) => plain(w.first_name).slice(0, 30);
const nameOf = (w: Who) => firstName(w) || (w.username ? `@${w.username}` : "Someone");
const person = (w: Who, by: To["by"]): To =>
  ({ id: w.id, name: nameOf(w), full: plain(`${w.first_name ?? ""} ${w.last_name ?? ""}`).slice(0, 50) || nameOf(w), username: w.username, bot: w.is_bot, by });
/** Paid in a group, so Telegram knows who it is. A friend from the app is somebody else's kind of name. */
const here = (x: Sent) => x.person.id.startsWith("tg");
const NO = /^\W*(?:no|not|nah|nope|cancel|stop|wrong|oops|don['’]?t)\b/i;
const LONG = "That's a lot. Just tell me who and how much.";
/** Enough to tell two people with one name apart. */
const label = (t: To) => (t.username && t.name !== `@${t.username}` ? `${t.name} (@${t.username})` : t.full ?? t.name);
const forNote = (o: Order) => (o.note ? ` for ${o.note}` : "");
const what = (o: Order) => `${both(o.cents!)} to ${label(o.to!)}${forNote(o)}`;
/** "Ada joined" and the start of a topic look like messages of theirs, and are not. */
const isNotice = (m: Message) => !!m.sender_chat || Object.keys(m).some((k) => /^(new_chat|left_chat|forum_topic|general_forum|group_chat|supergroup_chat|migrate|pinned|video_chat|message_auto)/.test(k));

export type Outside = {
  accounts: Accounts; api: Api; keep: Keep; kind: string;
  /** the bot's own username, once Telegram has said it */
  me(): string | undefined;
  /** the account somebody's private chat is on */
  account(id: number): Member | undefined;
  /** everybody who has a private chat with us, as Telegram last described them */
  people: Map<number, Who>;
};

export function createGroups({ accounts, api, keep, kind, me, account, people }: Outside) {
  const groups = new Map<number, Group>();
  const recent = new Map<string, number[]>();

  const live = (k: Kept): Group => ({ ...k, work: Promise.resolve(), queued: 0, said: [], hello: 0, sorry: 0 });
  function groupOf(id: number): Group {
    let g = groups.get(id);
    if (!g) groups.set(id, g = live(keep.get<Kept>(kind, `${id}`) ?? { id, orders: [] }));
    return g;
  }
  /** Only what is still open is written down. Nothing else about a group is. */
  function save(g: Group) {
    if (g.orders.length) keep.put(kind, `${g.id}`, { id: g.id, orders: g.orders } satisfies Kept);
    else keep.drop(kind, `${g.id}`);
  }

  function queue(g: Group, job: () => Promise<unknown>): Promise<void> {
    g.queued++;
    g.work = g.work.then(job).then(() => {}, async (e) => {
      if (isBusy(e)) return once(g, SLOW);
      console.error("pocketpenny in a group:", e instanceof Error ? e.message : "failed");
    }).then(() => { save(g); wind(g); }).catch((e) => console.error("pocketpenny in a group:", e instanceof Error ? e.message : "failed"))
      .finally(() => { g.queued--; });
    return g.work;
  }

  // ---------- speaking ----------

  type Under = { reply?: number; thread?: number; buttons?: object[][]; hint?: string; entities?: Entity[] };
  /** One message, under the one it answers. Nothing when enough was said for this minute. */
  async function say(g: Group, text: string, { reply, thread, buttons, hint, entities }: Under = {}, must = false): Promise<number | undefined> {
    const now = Date.now();
    g.said = g.said.filter((t) => now - t < 60_000);
    if (g.said.length >= A_MINUTE && !must) return undefined;
    g.said.push(now);
    try {
      const { message_id } = await api<{ message_id: number }>("sendMessage", {
        chat_id: g.id, text, link_preview_options: { is_disabled: true }, ...(thread ? { message_thread_id: thread } : {}), ...(entities ? { entities } : {}),
        ...(reply ? { reply_parameters: { message_id: reply, allow_sending_without_reply: true } } : {}),
        ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : hint ? { reply_markup: { force_reply: true, selective: true, input_field_placeholder: hint } } : {}),
      });
      return message_id;
    } catch (e) {
      if (e instanceof TelegramSaid && e.movedTo) move(g, e.movedTo);
      throw e;
    }
  }
  const takeButtons = (g: Group, o: Order) =>
    o.message ? api("editMessageReplyMarkup", { chat_id: g.id, message_id: o.message }).catch(() => {}) : undefined;
  async function once(g: Group, line: string) {
    if (Date.now() - g.sorry < 60_000) return;
    g.sorry = Date.now();
    await say(g, line);
  }
  async function hello(g: Group) {
    if (Date.now() - g.hello < 60_000) return;
    g.hello = Date.now();
    await say(g, HELLO);
  }
  const openChat = (start = true) => [[{ text: "Open Pocketpenny", url: `https://t.me/${me()}${start ? "?start=group" : ""}` }]];

  /** Changes what our message about a payment says. False when it cannot be changed anymore. */
  async function change(g: Group, o: Order, text: string): Promise<boolean> {
    if (!o.message) return false;
    if (o.text === text) return true;
    try { await api("editMessageText", { chat_id: g.id, message_id: o.message, text }); }
    catch (e) {
      if (!(e instanceof TelegramSaid) || e.code === 0 || e.code === 429 || e.code >= 500) throw e;
      if (e.movedTo) { move(g, e.movedTo); throw e; }
      if (!/not modified/i.test(e.message)) return false;
    }
    o.text = text;
    return true;
  }
  const drop = (g: Group, o: Order) => { g.orders = g.orders.filter((x) => x !== o); };

  // ---------- who is who ----------

  /** What Telegram says about somebody and this group. Null when it will not say. */
  async function look(g: Group, id: number): Promise<{ here: boolean; user: Who } | null> {
    try {
      const m = await api<{ status: string; is_member?: boolean; user: Who }>("getChatMember", { chat_id: g.id, user_id: id });
      if (people.has(id)) people.set(id, m.user);
      return { user: m.user, here: m.status === "restricted" ? !!m.is_member : m.status !== "left" && m.status !== "kicked" };
    } catch (e) {
      if (e instanceof TelegramSaid && e.code === 400) return null;
      throw e;
    }
  }

  /** Whether that name could be anybody else in this group. Not knowing counts as yes. */
  async function sharesName(g: Group, to: To, s: Member, by: number) {
    const others = new Map<number, string | undefined>();
    for (const p of people.values()) if (same(firstName(p), to.name)) others.set(p.id, to.name);
    for (const o of g.orders) if (o.to?.id != null && same(o.to.name, to.name)) others.set(o.to.id, to.name);
    // friends of the sender may have taken the name since
    const friends = [...new Set(s.account.sent.filter(here).map((x) => Number(x.person.id.slice(2))).reverse())].slice(0, 10);
    for (const id of friends) if (!others.has(id)) others.set(id, undefined);
    others.delete(to.id!);
    others.delete(by);
    if ([...others.values()].filter(Boolean).length > 8) return true;
    for (const [id, name] of others) {
      const seen = await look(g, id);
      if (seen ? seen.here && same(firstName(seen.user), to.name) : name) return true;
    }
    return false;
  }

  /** The words of a text that somebody here goes by, as far as we know: friends of the sender, and people we know in this group. */
  async function namesIn(g: Group, text: string, s?: Member) {
    const words = new Set(text.toLowerCase().match(/[\p{L}\p{M}]+/gu)), names = new Set<string>();
    for (const x of s?.account.sent ?? []) if (x.into && words.has(x.person.name.toLowerCase())) names.add(x.person.name.toLowerCase());
    let asked = 0;
    for (const p of people.values()) {
      const name = firstName(p).toLowerCase();
      if (!words.has(name) || names.has(name)) continue;
      if (++asked > 8 || (await look(g, p.id))?.here !== false) names.add(name);
    }
    return names;
  }

  // ---------- what was said ----------

  /** Where the words for us start, if there are any. Everything else in the group is none of our business. */
  function forUs(m: Message): { command?: "pay" | "tip" | "hello"; from: number } | undefined {
    const text = m.text ?? "", name = me();
    if (!text || !name || m.forward_origin || m.via_bot) return;
    const c = /^\/(\w+)(?:@(\w+))?\s*/.exec(text);
    if (c) {
      if (c[2] && !same(c[2], name)) return;
      const command = c[1].toLowerCase();
      return command === "pay" || command === "tip" ? { command, from: c[0].length } : command === "start" || command === "help" ? { command: "hello", from: 0 } : undefined;
    }
    // Telegram may keep this one to itself. If it does come, it is a payment too.
    const called = /^@(\w+)[\s,:]*/.exec(text);
    if (same(called?.[1], name)) return { command: "pay", from: called![0].length };
    const to = m.reply_to_message?.from;
    return to?.is_bot && same(to.username, name) ? { from: 0 } : undefined;
  }

  /** Who, how much and what for. People are the ones Telegram marks, or this sender has paid before.
      Any word that may be somebody else's name is asked about, never passed over. */
  function understand(m: Message, { from, command }: { from: number; command?: string }, on: Order | undefined, names: Set<string>, s?: Member) {
    const asked = on?.step === "asking";
    const text = m.text!, marked: To[] = [];
    let words = command === "tip" ? "tip " : command || asked ? "pay " : "", at = from;
    for (const e of [...(m.entities ?? [])].sort((a, b) => a.offset - b.offset)) {
      if ((e.type !== "mention" && e.type !== "text_mention") || e.offset < at) continue;
      const end = e.offset + e.length, username = text.slice(e.offset + 1, end);
      const to: To = e.user ? person(e.user, "here") : { username, name: `@${username}`, by: "username", bot: same(username, me()) };
      let n = marked.findIndex((x) => x.id === to.id && same(x.username, to.username));
      if (n < 0) n = marked.push(to) - 1;
      if (n >= NAMES.length) break;
      words += text.slice(at, e.offset) + NAMES[n];
      at = end;
    }
    words += text.slice(at);
    // "10 for lunch to @ada": she is who, not part of what for
    words = words.replace(new RegExp(`^((?:pay|tip) )?(.*\\bfor\\b.*?)\\s+to (${NAMES.join("|")})\\b`, "is"), "$1$3 $2");

    const r0 = m.reply_to_message;
    // in a topic, a message that answers nobody can still point at the topic's own first message
    const picked = command && r0?.from && !r0.from.is_bot && !isNotice(r0) && !(m.is_topic_message && r0.message_id === m.message_thread_id) ? person(r0.from, "here") : undefined;
    const marks = marked.slice(0, NAMES.length).map((_, n) => ({ id: NAMES[n], name: NAMES[n] }) as Person);
    // "make it 5" about a payment that was said in dollars is dollars. Said in full it is a new one
    const reads = (of: Person[]) => { const r = read(words, of); return on?.dollars && !(r.verb && r.groups.some((x) => x.who.length && x.amount)) ? read(words, of, true) : r; };
    let r = reads(marks);
    const paid = picked ? [] : paidBefore(s, r.others.map((o) => o.word));
    if (paid.length) r = reads([...marks, ...paid]);

    const who = [...new Set(r.groups.flatMap((x) => x.who.map((p) => p.id)))], amounts = r.groups.flatMap((x) => (x.amount ? [x.amount] : []));
    const known = paid.find((p) => p.id === who[0]);
    const said: To | undefined = known ? { id: Number(known.id.slice(2)), name: known.name, by: "name" } : marked[NAMES.indexOf(who[0])];
    const isName = (w: string) => names.has(w.toLowerCase());
    // whoever it is may be called by all of their name
    const met = known && people.get(Number(known.id.slice(2))), own = picked?.full ?? (met && person(met, "name").full) ?? "";
    const theirs = (w: string) => own.split(/\s+/).some((n) => same(n, w)) || (AROUND.has(w.toLowerCase()) && !isName(w));
    // before the amount, or after "to", a word is somebody. After the amount it is what for, unless somebody here goes by it
    const odd = r.others.filter((o) => !theirs(o.word) && (isName(o.word) || !(o.after && !o.to && isPlain(o.word.toLowerCase()))));
    // "10 for ada" and "10 for lunch to ada", in reply to somebody else
    const written = r.groups.find((x) => x.note)?.note ?? "", inNote = [...written.matchAll(/\bto ([\p{L}'’-]+)/giu)].map((x) => x[1]);
    if (!said && /^[\p{L}'’-]+$/u.test(written)) inNote.push(written);
    const marksInNote = !said && NAMES.some((n) => written.toLowerCase().includes(n));
    // without a payment in it, a word nobody is called is just talk
    const clear = !!command || asked || r.verb || amounts.length > 0;
    const which = [r.stranger && !theirs(r.stranger) ? r.stranger : undefined, odd.find((o) => !o.after || o.to || isName(o.word))?.word].find((w) => w && (clear || isName(w)))
      ?? inNote.find((w) => !theirs(w) && isName(w));
    // "10 pizza" says what for. "10 from last night" does not say it well enough to repeat
    const tail = r.others.filter((o) => o.after && !AROUND.has(o.word.toLowerCase())), says = !r.later && tail.every((o) => odd.includes(o));
    const note = (written || (says ? tail.map((o) => o.word).join(" ") : ""))
      .replace(new RegExp(NAMES.join("|"), "gi"), (n) => marked[NAMES.indexOf(n.toLowerCase())]?.name ?? "").replaceAll("@", "");
    return {
      to: which ? undefined : said ?? picked, which, note: note || undefined, asks: r.asks, verb: r.verb, later: r.later, scale: r.scale, dollars: r.dollars,
      many: who.length > 1 || amounts.length > 1 || marked.length > NAMES.length || (!!said && (!!which || (!!picked && said.id !== picked.id && /\b(?:and|both)\b|&/i.test(words)))) || (marksInNote && !!(picked ?? on?.to)),
      // a tip without an amount is their usual, which only their own account knows
      cents: amounts[0]?.currency === "USD" && !r.scale ? amounts[0].cents : r.tip && !amounts.length && !r.unclear && s ? usual(s.account) : undefined,
      why: amounts[0] && amounts[0].currency !== "USD" ? "I send pennies, or dollars. " : r.unclear ? "I couldn't read that amount. " : "",
    };
  }

  /** People this sender has paid, with their name typed letter for letter, and not in the note. Two of them with one name are neither. */
  function paidBefore(s: Member | undefined, words: string[]): Person[] {
    const all = new Map(s?.account.sent.filter((x) => here(x) && words.some((w) => same(w, x.person.name))).map((x) => [x.person.id, x.person]));
    // and nobody beside them whose name is nearly the same
    return [...all.values()].filter((p, _, list) => list.filter((q) => same(q.name, p.name)).length === 1 && !words.some((w) => !same(w, p.name) && whoIs(w.toLowerCase(), [p])));
  }

  async function onMessage(g: Group, m: Message, said: NonNullable<ReturnType<typeof forUs>>) {
    if (Date.now() / 1_000 - m.date > LATE) return once(g, AWAY);
    if (said.command === "hello") return hello(g);
    const by = m.from!, mine = account(by.id), { command } = said, thread = m.is_topic_message ? m.message_thread_id : undefined;
    // their own payment, when they reply to what we said about it
    const on = command ? undefined : g.orders.find((o) => o.message === m.reply_to_message!.message_id && o.by === by.id && o.step !== "going");
    // whatever a very long text says, it is not a payment, and not a yes to one
    if (m.text!.length > 300) {
      if (!command && !on) return;
      if (on) { drop(g, on); save(g); await takeButtons(g, on); }
      return void await say(g, LONG, { reply: m.message_id, thread });
    }
    const r = understand(m, said, on, await namesIn(g, m.text!, mine), mine);
    // under one of our messages people also just talk
    const change = !!on && (!!r.to || !!r.which || r.many || r.cents != null || !!r.why || !!r.note || !!r.scale);
    const full = r.verb && !!(r.to || r.which) && r.cents != null;
    const answer = command ? undefined : read(m.text!, []).answer ?? (on && !change && NO.test(m.text!) ? "no" : undefined);
    if (answer) {
      // a yes from anybody else, or to anything else, is just talk
      if (!on || answer === "hold") return;
      if (on.step === "waiting") return decide(g, on, answer === "yes", m.message_id);
      if (answer === "no") { drop(g, on); await say(g, "Okay.", { reply: m.message_id, thread }); }
      return;
    }
    if (r.asks && ABOUT_THEM.includes(r.asks) && !r.to && r.cents == null && mine) {
      await accounts.text(mine, m.text!.slice(said.from), () => false, { via: "telegram" });
      return inTheirChat(g, m.message_id, thread);
    }
    if (!command && !change && !full) return;
    // from here on the old one is over, whatever comes of the new one
    if (on) { drop(g, on); save(g); await takeButtons(g, on); }
    if (r.many) return void await say(g, "One person at a time here.", { reply: m.message_id, thread });
    // said in full it is a new payment, otherwise it changes the one it answers
    const was = full ? undefined : on;
    await next(g, {
      id: randomUUID(), by: by.id, from: nameOf(by), step: "asking", at: 0, reply: m.message_id, message: 0, thread, text: "",
      to: r.which ? undefined : r.to ?? was?.to, cents: r.cents ?? (r.why || r.scale ? undefined : was?.cents), note: r.note ?? was?.note,
      ...(r.dollars || was?.dollars ? { dollars: true as const } : {}),
    }, r.why || (r.later ? "I can only send right now, not later. " : ""), r.which);
  }

  const inTheirChat = (g: Group, reply: number, thread?: number) => say(g, "Answered in our chat.", { reply, thread, buttons: openChat(false) });

  // ---------- one payment, a step at a time ----------

  /** Asks for what is missing, waits for an account, or reads the payment back. Money never moves here. */
  async function next(g: Group, o: Order, lead = "", which?: string): Promise<void> {
    const put = async (step: Order["step"], text: string, more: Under = {}) => {
      const message = await say(g, text, { reply: o.reply, thread: o.thread, ...more });
      if (message == null) return;
      // one at a time from each of them, one invitation to each person, and a few invitations in all
      const before = g.orders.filter((x) => x.by === o.by && (x.step === "asking" || x.step === "waiting" || (x.step === "opening" && x.to?.id === o.to?.id && x.to?.username === o.to?.username)));
      const invited = g.orders.filter((x) => x.step === "opening" && !before.includes(x)), own = invited.filter((x) => x.by === o.by);
      if (step === "opening") before.push(...own.slice(0, Math.max(own.length - INVITES + 1, 0)));
      if (g.orders.length - before.length >= MOST) before.push(...invited.filter((x) => !before.includes(x)).slice(0, 1));
      g.orders = [...g.orders.filter((x) => !before.includes(x)), { ...o, step, text, message, at: Date.now() }];
      save(g);
      for (const x of before) if (x.step === "waiting") await takeButtons(g, x);
    };
    const over = (text: string) => say(g, text, { reply: o.reply, thread: o.thread }).then(() => {});

    const mine = account(o.by);
    if (!mine) return put("opening", "You're not on Pocketpenny yet, so nothing was sent.", { buttons: openChat() });
    const whoIsIt = (name: string) => put("asking", `${lead}Which ${name}? Type @ and pick them, or reply to them with /pay ${!o.cents ? 10 : o.dollars ? usd(o.cents) : count(o.cents)}.`, { hint: "@name" });
    if (which) return whoIsIt(which);
    if (!o.to) return o.cents ? put("asking", `${lead}Who gets the ${both(o.cents)}?`, { hint: "@name" }) : put("asking", `${lead}Who, and how much?`, { hint: "@name 10 for lunch" });

    if (o.to.id == null) {
      const met = [...people.values()].findLast((p) => same(p.username, o.to!.username));
      if (met) o.to = person(met, "username");
    }
    if (o.to.bot) return over("That's a bot.");
    if (o.to.id === o.by) return over("That's you.");
    if (o.to.id != null) {
      const seen = await look(g, o.to.id), { by, name, username } = o.to;
      // whoever has that @username now is not the one we met
      if (seen && by === "username" && !same(seen.user.username, username)) o.to = { username, name: `@${username}`, by };
      else if (seen && !seen.here) return over(`${label(o.to)} isn't in this group, so nothing was sent.`);
      else if (by === "name" && (!seen || !same(firstName(seen.user), name) || await sharesName(g, o.to, mine, o.by))) { o.to = undefined; return whoIsIt(name); }
      else if (by === "username" && !seen) return over(`I can't tell if ${label(o.to)} is in this group. Reply to them with /pay instead.`);
      else if (seen) o.to = person(seen.user, by);
    }
    const to = o.to, theirs = to.id == null ? undefined : account(to.id);
    if (!theirs) return put("opening", `${label(to)} isn't on Pocketpenny yet, so nothing was sent.`, { buttons: openChat() });
    if (theirs === mine) return over("That's you.");
    if (!o.cents) return put("asking", `${lead}How much for ${to.name}?`, { hint: "10 for lunch" });

    const why = accounts.cannotSend(mine, o.cents);
    if (why) return stopped(g, o, mine, why);
    o.account = mine.id;
    const text = `${lead}${what(o)}. Send it?`, name = label(to);
    await put("waiting", text, {
      buttons: [[{ text: "Not now", callback_data: `no ${o.id}` }, { text: "Yes", callback_data: `yes ${o.id}`, style: "success" }]],
      // without a @username, their name still opens their profile
      ...(to.username ? {} : { entities: [{ type: "text_mention", offset: lead.length + both(o.cents).length + 4, length: name.length, user: { id: to.id!, is_bot: false, first_name: to.name } }] }),
    });
  }

  /** Too much for today, or more than they have: they read why in their own chat. */
  async function stopped(g: Group, o: Order, s: Member, why: string) {
    accounts.other(s, `${why} I left the ${both(o.cents!)} to ${o.to!.name}.`, "telegram");
    await inTheirChat(g, o.reply, o.thread);
  }

  /** Yes or no from the one who asked. Everything is looked at again, because time has passed. */
  async function decide(g: Group, o: Order, yes: boolean, reply?: number): Promise<void> {
    const leave = async (text: string) => { drop(g, o); save(g); if (!(await change(g, o, text))) await takeButtons(g, o); };
    const not = `Not sent: ${what(o)}.`;
    if (Date.now() - o.at >= GOOD_FOR) {
      await leave(not);
      if (reply) await say(g, OLD, { reply, thread: o.thread });
      return;
    }
    if (!yes) return leave(not);
    if ((await look(g, o.to!.id!))?.here === false) return leave(`${not} ${o.to!.name} left the group.`);
    // from here to the payment nothing waits, so nothing can change in between
    const mine = account(o.by), theirs = account(o.to!.id!);
    // it was read back from another account, or theirs is gone
    if (!mine || mine.id !== o.account || !theirs || theirs === mine) return leave(not);
    const { id, cents, note, to } = o, { username } = people.get(o.by) ?? {};
    // a @username cannot be made to read like something we would say. A first name can
    const why = accounts.give(mine, theirs, { id, cents: cents!, note, from: `${username ? `@${username}` : "Someone"} from a group`, person: { id: `tg${to!.id}`, name: to!.name, currency: "USD" } });
    if (why) { await leave(not); return stopped(g, o, mine, why); }
    o.step = "going";
    save(g);
    await follow(g, o);
  }

  /** Keeps our message in step with the money, until it has ended and the group has heard. */
  async function follow(g: Group, o: Order): Promise<void> {
    if (!g.orders.includes(o)) return;
    const s = accounts.find(o.account), p = s?.account.sent.find((x) => x.id === o.id);
    if (!p && o.step !== "going") return;
    o.step = "going";
    const end = !p || p.status === "landed" || p.status === "failed";
    // the account is gone, and with it how this ended: better to say nothing
    if (!s) { drop(g, o); return void await takeButtons(g, o); }
    const text = !p || p.status === "failed" ? `Not sent: ${what(o)}. It never left.`
      : p.status === "landed" ? `${o.from} sent ${o.to!.name} ${both(o.cents!)}${forNote(o)}.`
      : `${p.status === "unsure" ? "Still on its way" : "Sending"}: ${what(o)}.`;
    try {
      // somebody deleted our message, or the group is a new one: how it ended is told anyway
      if (!(await change(g, o, text)) && end) await say(g, text, { reply: o.reply, thread: o.thread }, true);
    } catch (e) {
      const lost = !(e instanceof TelegramSaid) || e.code === 0 || e.code === 429 || e.code >= 500;
      if (end && lost) setTimeout(() => void queue(g, () => follow(g, o)), 20_000).unref();
      if (lost || !end) throw e;
      console.error("pocketpenny in a group:", (e as Error).message);
    }
    if (end) drop(g, o);
  }

  async function onTap(g: Group, tap: Tap) {
    const o = g.orders.find((x) => x.message === tap.message!.message_id && tap.data?.endsWith(` ${x.id}`));
    const notice = !o ? OLD : o.by !== tap.from.id ? `Only ${o.from} can answer this one.` : o.step === "waiting" && Date.now() - o.at >= GOOD_FOR ? OLD : undefined;
    // Telegram refuses to answer a tap that has been lying around, so then it does not count
    const fresh = await api("answerCallbackQuery", { callback_query_id: tap.id, ...(notice ? { text: notice } : {}) }).then(() => true, () => false);
    if (!o || o.by !== tap.from.id || o.step !== "waiting") return;
    if (!fresh) return once(g, AWAY);
    await decide(g, o, tap.data!.startsWith("yes "));
  }

  // ---------- the group itself ----------

  async function onPlace(g: Group, { old_chat_member: was, new_chat_member: is }: NonNullable<Update["my_chat_member"]>) {
    const inside = (status: string) => status !== "left" && status !== "kicked";
    if (!inside(is.status)) g.orders = g.orders.filter((o) => o.step === "going");
    else if (!inside(was.status)) await hello(g);
  }

  /** A group that grows gets a new id. A read-back stays behind, so its old Yes is good for nothing. */
  function move(g: Group, id: number) {
    if (id === g.id) return;
    const to = groupOf(id), along = g.orders.filter((o) => o.step === "going" || o.step === "opening").map((o) => ({ ...o, message: 0, reply: 0, thread: undefined }));
    to.orders.push(...along);
    Object.assign(to, { hello: Math.max(g.hello, to.hello) });
    save(to);
    g.orders = [];
    save(g);
    for (const o of along) if (o.step === "going") void queue(to, () => follow(to, o));
  }

  /** Wakes up when the next read-back is over, to take its buttons away. */
  function wind(g: Group) {
    clearTimeout(g.clock);
    const ends = g.orders.flatMap((o) => (o.step === "going" ? [] : [o.at + (o.step === "opening" ? A_DAY : GOOD_FOR)]));
    if (ends.length) (g.clock = setTimeout(() => void queue(g, async () => {
      for (const o of [...g.orders]) {
        if (o.step === "going" || Date.now() - o.at < (o.step === "opening" ? A_DAY : GOOD_FOR)) continue;
        drop(g, o);
        if (o.step === "waiting") await change(g, o, `Not sent: ${what(o)}.`).catch(() => {});
      }
    }), Math.max(Math.min(...ends) - Date.now(), 0) + 50)).unref();
  }

  function tooMany(id: number, tap: boolean) {
    const each = tap ? TAPS : TEXTS, key = `${tap ? "taps" : "texts"} ${id}`;
    const now = Date.now();
    if (recent.size > 2_000) for (const [who, times] of recent) if (now - times.at(-1)! > 60_000) recent.delete(who);
    if (groups.size > 1_000) for (const [at, g] of groups) if (!g.orders.length && !g.queued && now - Math.max(g.hello, g.said.at(-1) ?? 0) > 60_000) groups.delete(at);
    // what was turned away does not count, so a minute's rest is always enough
    const times = (recent.get(key) ?? []).filter((t) => now - t < 60_000);
    if (times.length >= each) return true;
    recent.set(key, [...times, now]);
    return false;
  }

  /** Everything that happens in a group. Settles once it has been dealt with. */
  function receive(u: Update): Promise<void> {
    const tap = u.callback_query, m = u.message, mine = u.my_chat_member, done = Promise.resolve();
    const place = tap?.message?.chat ?? m?.chat ?? mine?.chat;
    if (!place) return done;
    if (mine) return queue(groupOf(place.id), () => onPlace(groupOf(place.id), mine));
    if (m?.migrate_to_chat_id || m?.migrate_from_chat_id) {
      const old = groupOf(m.migrate_from_chat_id ?? place.id), id = m.migrate_to_chat_id ?? place.id;
      return queue(old, async () => move(old, id));
    }
    const from = tap?.from ?? m?.from, said = m && forUs(m);
    // an anonymous admin or a channel is not anybody, so it has no money
    if (!from || from.is_bot || m?.sender_chat || (!tap && !said)) return done;
    if (people.has(from.id)) people.set(from.id, from);
    const g = groupOf(place.id);
    if (tooMany(from.id, !!tap)) {
      if (tap) return api("answerCallbackQuery", { callback_query_id: tap.id, text: SLOW }).then(() => {}, () => {});
      return g.queued ? done : queue(g, () => once(g, SLOW));
    }
    return queue(g, () => (tap ? onTap(g, tap) : onMessage(g, m!, said!)));
  }

  /** Somebody has an account now. What waited for that is read back in its group, and still needs a yes. */
  function opened(who: Who) {
    const isThem = (o: Order) => o.by === who.id || (o.to?.id != null ? o.to.id === who.id : same(o.to?.username, who.username));
    const all = [...groups.values()].flatMap((g) => g.orders.filter((o) => o.step === "opening" && isThem(o)).map((o) => ({ g, o })));
    for (const { g, o } of all.sort((a, b) => b.o.at - a.o.at).slice(0, 3)) void queue(g, async () => {
      if (!g.orders.includes(o)) return;
      drop(g, o);
      await takeButtons(g, o);
      await next(g, { ...o, id: randomUUID() }, o.by === who.id ? "" : `${nameOf(who)} is here now. `);
    });
  }

  // after a restart: payments that were moving, and read-backs that ran out
  for (const [, k] of keep.all<Kept>(kind)) {
    const g = live(k);
    groups.set(g.id, g);
    void queue(g, async () => { for (const o of [...g.orders]) await follow(g, o); });
  }

  return {
    receive, opened,
    /** Something changed on an account: the groups waiting for its payments hear of it. */
    changed(s: Member) {
      for (const g of groups.values()) for (const o of g.orders) if (o.account === s.id && o.step === "going") void queue(g, () => follow(g, o));
    },
    busy: () => [...groups.values()].some((g) => g.queued),
  };
}
