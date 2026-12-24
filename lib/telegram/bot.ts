/* Penny in Telegram, in a private chat. What she does in a group is in group.ts.
   A private chat starts as its own Leo, with an account of its
   own. With a code from the app it becomes that account instead, as Leo or as Maya.
   This only carries words and taps across: what they mean, and whether money may
   move, is decided in lib/brain like everywhere else.

   What can approve a payment here:
   - Yes, tapped under the read-back it belongs to, found by that message's number;
   - a yes the person typed themselves, after the read-back was in their chat.
   A forward, an edit, a picture or an old text never can, and neither can anything
   said in a group: a payment asked for there is approved there.

   A code can come from a link somebody else sent, so it moves the chat only once
   they have been told what it does and have pressed "It's mine". Typing never does. */

import { FORWARDED } from "../brain/brain.ts";
import { read } from "../brain/read.ts";
import { EXAMPLE, list } from "../brain/say.ts";
import { isBusy, START, type Demo, type Line } from "../demo/demo.ts";
import { codeIn, type Side } from "../demo/link.ts";
import type { Keep } from "../keep.ts";
import { eur, usd } from "../money.ts";
import { PEOPLE } from "../people.ts";
import { TelegramSaid, type Api } from "./api.ts";
import { createGroups, firstName } from "./group.ts";

export type Who = { id: number; is_bot: boolean; first_name?: string; last_name?: string; username?: string };
type Where = { id: number; type: string };
/** A marked piece of a text. "mention" is a @username, "text_mention" is somebody picked by name. */
export type Entity = { type: string; offset: number; length: number; user?: Who };
export type Message = {
  message_id: number; date: number; chat: Where; from?: Who; text?: string; entities?: Entity[]; forward_origin?: object; via_bot?: object;
  reply_to_message?: Message;
  /** a channel, or an admin who stays anonymous */
  sender_chat?: object;
  message_thread_id?: number; is_topic_message?: boolean;
  /** the group has a new id, or had an old one */
  migrate_to_chat_id?: number; migrate_from_chat_id?: number;
};
export type Update = {
  update_id: number;
  message?: Message;
  edited_message?: Message;
  callback_query?: { id: string; from: Who; data?: string; message?: { message_id: number; chat: Where } };
  /** Penny was added somewhere, or taken out */
  my_chat_member?: { chat: Where; old_chat_member: { status: string }; new_chat_member: { status: string } };
};
export const WANTED = ["message", "edited_message", "callback_query", "my_chat_member"];

type MoneyLine = Extract<Line, { kind: "money" }>;
/** What is written down about a chat. Message numbers matter: they say which payment a tap or a yes belongs to. */
type Kept = {
  id: number;
  /** who this is, as Telegram last said, so somebody in a group can pay their @username */
  who?: Who;
  /** the account this chat opened for itself */
  own?: string;
  /** the account it shows now, whose side of it, and the last line it was sent */
  at?: { session: string; side: Side; shown: number };
  /** payments still moving: the message that shows each, by line */
  money: Record<number, { message: number; text: string }>;
  /** which payment each read-back was about, by message */
  reads: Record<number, string>;
  /** the waiting payment, and the read-back that has its buttons now */
  asked?: { draft: string; buttons: number };
  /** the last code they sent, and the message that asks whether the account is theirs.
      It is kept once answered: a yes typed after it was not said to an older payment. */
  joining?: { code: string; message: number; open: boolean };
  /** when they last sent a wrong code */
  wrong: number[];
};
type Chat = Kept & {
  /** everything in a chat happens one after another, starting over included */
  work: Promise<void>;
  queued: number;
  /** when they last wrote, for counting how much */
  recent: number[];
  /** when Penny last said she was away, or to slow down */
  told: number;
};

const LATE = 5 * 60;
const HOUR = 3_600_000;
/** texts and taps a minute from one person */
const A_MINUTE = 30;
const WRONG_CODES = 5;
const AWAY = "I was away for a bit. Say that again?";
const SLOW = "Slow down a little. Try me again in a minute.";
const BUSY = "A lot of people are trying me right now. Come back in a few minutes.";

/** `app` is where the app lives, once it has an address a phone can open. `kind` keeps two bots' chats apart.
    `me` is the bot's own username, once Telegram has said it. */
export function createBot(demo: Demo, api: Api, keep: Keep, { app, kind = "telegram chat", me = () => undefined }: { app?: string; kind?: string; me?: () => string | undefined } = {}) {
  const chats = new Map<number, Chat>(), people = new Map<number, Who>();
  const send = (chat: number, text: string, buttons?: object[][]) =>
    api<{ message_id: number }>("sendMessage", {
      chat_id: chat, text, link_preview_options: { is_disabled: true }, ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    });

  const hello = (name: string) =>
    `Hi${name ? ` ${name}` : ""}. You have ${usd(START)} of test money. You can pay ${list(PEOPLE.map((p) => p.name))}. Like: send maya 20 for dinner.`;

  const live = (k: Kept): Chat => ({ ...k, work: Promise.resolve(), queued: 0, recent: [], told: 0 });
  function chatOf(id: number): Chat {
    let c = chats.get(id);
    if (!c) chats.set(id, c = live(keep.get<Kept>(kind, `${id}`) ?? { id, money: {}, reads: {}, wrong: [] }));
    return c;
  }
  const save = ({ id, who, own, at, money, reads, asked, joining, wrong }: Chat) =>
    keep.put(kind, `${id}`, { id, who, own, at, money, reads, asked, joining, wrong } satisfies Kept);

  /** The account this chat is on: the one it was linked to, or its own. */
  function where(c: Chat) {
    const linked = demo.linkedTo(c.id), own = demo.find(c.own);
    return linked ? { ...linked, linked: true } : own ? { s: own, side: "leo" as Side, linked: false } : undefined;
  }

  const groups = createGroups({
    demo, api, keep, kind: `${kind} group`, me, people,
    account: (id) => (chats.has(id) || keep.get(kind, `${id}`) ? where(chatOf(id)) : undefined),
  });
  const intoGroup = () => (me() ? [[{ text: "Add me to a group", url: `https://t.me/${me()}?startgroup=hi` }]] : undefined);

  /** Points the chat at an account, from here on. Nothing from before can reach it: not a button, not a read-back. */
  function face(c: Chat, at: Pick<NonNullable<ReturnType<typeof where>>, "s" | "side">, shown = at.s.nextLine - 1) {
    c.at = { session: at.s.id, side: at.side, shown };
    Object.assign(c, { money: {}, reads: {}, asked: undefined });
  }

  /** A new account of its own. */
  function begin(c: Chat, greeting?: string) {
    const s = demo.open(`tg${c.id}`, demo.find(c.own), { hello: greeting });
    c.own = s.id;
    face(c, { s, side: "leo" }, 0);
    return s;
  }

  /** One thing at a time in each chat, in the order it came. */
  function queue(chat: Chat, job: () => Promise<unknown>): Promise<void> {
    chat.queued++;
    chat.work = chat.work.then(job).then(() => {}, (e) => console.error("penny on telegram:", e instanceof Error ? e.message : "failed"))
      .then(() => save(chat)).catch((e) => console.error("penny on telegram:", e instanceof Error ? e.message : "failed"))
      .finally(() => { chat.queued--; });
    return chat.work;
  }

  // ---------- what Penny says ----------

  /** Follows the app when the account under this chat was started over, or taken away. */
  async function follow(c: Chat) {
    const at = where(c);
    if (c.at && (at?.s.id !== c.at.session || at.side !== c.at.side)) {
      const before = c.asked, was = c.at;
      if (at) face(c, at); else Object.assign(c, { at: undefined, money: {}, reads: {}, asked: undefined });
      await takeButtons(c.id, before);
      if (at?.linked && at.side === "leo") await send(c.id, `You started over in the app. You have ${usd(at.s.account.balance)}.`);
      else if (was.session !== c.own) await send(c.id, "This chat isn't on that account anymore.");
    } else if (at && !c.at) face(c, at);
    return at;
  }

  async function show(c: Chat) {
    const at = await follow(c);
    if (!at) return;
    const { s, side } = at, here = c.at!;
    for (const line of [...s[side]]) {
      if (line.id <= here.shown) continue;
      try { await tell(c, line, side === "leo" ? s.account.draft : null); }
      catch (e) {
        // no answer from Telegram: this line is still owed. A plain no will not turn into a yes.
        if (!(e instanceof TelegramSaid) || e.code === 0 || e.code >= 500) { setTimeout(() => void queue(c, () => show(c)), 20_000).unref(); throw e; }
        console.error("penny on telegram:", e.message);
      }
      here.shown = line.id;
      save(c);
    }
    if (c.asked && c.asked.draft !== s.account.draft?.id) { await takeButtons(c.id, c.asked); c.asked = undefined; }
    for (const line of s[side]) {
      const was = c.money[line.id];
      if (!was || line.kind !== "money") continue;
      const text = sending(line), buttons = receipt(line);
      if (text !== was.text)
        await api("editMessageText", { chat_id: c.id, message_id: was.message, text, ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}) });
      if (line.status === "landed" || line.status === "failed") delete c.money[line.id]; else was.text = text;
    }
  }

  /** Puts one new line in the chat. Money shows up wherever it was sent from. Words stay in the chat they were said in. */
  async function tell(c: Chat, line: Line, draft: { id: string; needs: "yes" | "face" } | null) {
    if (line.kind === "money") {
      const text = sending(line), { message_id } = await send(c.id, text, receipt(line));
      if (line.status !== "landed" && line.status !== "failed") c.money[line.id] = { text, message: message_id };
      return;
    }
    if (line.from !== "penny" || line.via !== "telegram") return;
    const about = line.asks && line.asks === draft?.id ? line.asks : undefined;
    // a face can only be asked for in the app
    if (about && draft?.needs === "face")
      return void await send(c.id, `${line.text}${app ? "" : " Face ID is in the app."}`, app ? [[{ text: "Use Face ID", url: app }]] : undefined);
    const { message_id } = await send(c.id, line.text,
      about ? [[{ text: "Not now", callback_data: "no" }, { text: "Yes", callback_data: "yes", style: "success" }]] : line.hello ? intoGroup() : undefined);
    if (!about) return;
    c.reads[message_id] = about;
    for (const old of Object.keys(c.reads).slice(0, -20)) delete c.reads[Number(old)];
    await takeButtons(c.id, c.asked);
    c.asked = { draft: about, buttons: message_id };
  }

  /** Yes only ever sits under the newest read-back. Even if this fails, an old one does nothing. */
  const takeButtons = async (chat: number, asked?: { buttons: number }) => {
    if (asked) await api("editMessageReplyMarkup", { chat_id: chat, message_id: asked.buttons }).catch(() => {});
  };

  function sending(l: MoneyLine): string {
    const note = l.note ? ` for ${l.note}` : "", what = `${usd(l.cents)} to ${l.name}${note}`;
    if (l.dir === "in") return `${l.name} sent you ${l.eurCents != null ? eur(l.eurCents) : usd(l.cents)}${note}.`;
    if (l.status === "landed") return `You sent ${l.name} ${usd(l.cents)}${note}.${l.eurCents != null ? ` ${l.name} got ${eur(l.eurCents)}.` : ""}`;
    if (l.status === "failed") return `Not sent: ${what}.`;
    return `${l.status === "unsure" ? "Still on its way" : "Sending"}: ${what}.`;
  }
  const receipt = (l: MoneyLine) => (l.status === "landed" && l.receipt ? [[{ text: "Receipt", url: l.receipt }]] : undefined);

  // ---------- what people say ----------

  /** Settles once whatever they sent has been dealt with. */
  function receive(u: Update): Promise<void> {
    const tap = u.callback_query, message = u.message ?? u.edited_message, done = Promise.resolve();
    const from = tap?.from ?? message?.from, place = tap?.message?.chat ?? message?.chat ?? u.my_chat_member?.chat;
    if (place?.type === "group" || place?.type === "supergroup") return groups.receive(u);
    // only a person, alone with Penny
    if (!from || from.is_bot || place?.type !== "private" || place.id !== from.id) return done;
    const text = message?.text?.trim() ?? "";
    // Telegram also calls it an edit when a shared place moves
    if (u.edited_message && !text) return done;
    tidy();
    const chat = chatOf(from.id), now = Date.now();
    chat.recent = [...chat.recent.filter((t) => now - t < 60_000), now].slice(-A_MINUTE - 1);
    if (chat.recent.length > A_MINUTE || chat.queued > 60) return once(chat, SLOW).catch(() => {});
    return queue(chat, async () => {
      const had = where(chat), was = chat.who;
      chat.who = from;
      people.set(from.id, from);
      try { await (tap ? onTap(chat, tap) : onMessage(chat, message!, text, !!u.edited_message)); }
      catch (e) {
        if (!isBusy(e)) throw e;
        await once(chat, where(chat) ? SLOW : BUSY);
      }
      // somebody in a group may have been waiting for this
      if (where(chat)?.side === "leo" && (had?.side !== "leo" || was?.username !== from.username)) groups.opened(from);
    });
  }

  async function onTap(c: Chat, tap: NonNullable<Update["callback_query"]>) {
    // Telegram refuses to answer a tap that has been lying around, so then it does not count
    const fresh = await api("answerCallbackQuery", { callback_query_id: tap.id }).then(() => true, () => false);
    if (!fresh) return once(c, AWAY);
    if (tap.data === "mine" || tap.data === "not mine") {
      if (c.joining?.open && c.joining.message === tap.message!.message_id) await joined(c, tap.data === "mine", firstName(tap.from));
      return;
    }
    const at = await follow(c);
    if (at?.side === "maya") return;
    const s = at?.s ?? begin(c);
    if (tap.data === "yes" || tap.data === "no") demo.button(s, tap.data, c.reads[tap.message!.message_id] ?? "old", "telegram");
  }

  async function onMessage(c: Chat, m: Message, text: string, edited: boolean) {
    // sent while Penny was off: nobody expects it to count now
    if (!edited && Date.now() / 1_000 - m.date > LATE) return once(c, AWAY);
    const own = !edited && !m.forward_origin && !m.via_bot, name = firstName(m.from!);
    const code = own && codeIn(text.replace(/^\/start\s+/i, ""));
    if (code) return join(c, code);
    // what was on their screen when they typed this: the newest read-back, and whether a code was asked about after it
    const readBack = Math.max(0, ...Object.keys(c.reads).map(Number).filter((id) => id < m.message_id));
    const aboutCode = !!c.joining && c.joining.message > readBack;
    if (own && aboutCode && c.joining!.open && demo.codeWorks(c.joining!.code) && read(text, PEOPLE).answer)
      return void await send(c.id, "Tap a button for that one.");

    let at = await follow(c);
    const again = own && /^\/new\b/i.test(text);
    if (own && at?.linked && /^\/unlink\b/i.test(text)) { demo.unlink(at.s, at.side); return; }
    if (own && /^\/group\b/i.test(text)) return void await send(c.id, "Add me to a group and pay anyone there. Reply to them with /pay 10.", intoGroup());
    let over = !!at && again && !at.linked && !demo.moving(at.s);
    if (at && over) {
      // whatever happened in this chat is told before it is left behind, and a friend's payment may have set off to it meanwhile
      do await show(c); while (c.at?.session === at.s.id && (at.s.leo.at(-1)?.id ?? 0) > c.at.shown);
      over = !demo.moving(at.s);
    }
    if (!at || over) {
      const before = c.asked, greet = own && /^\/(start|new)\b/i.test(text);
      at = { s: begin(c, greet ? hello(name) : undefined), side: "leo", linked: false };
      await takeButtons(c.id, before);
      if (greet) return;
    }
    const { s, side, linked } = at, say = (line: string) => demo.other(s, line, side, "telegram");
    if (edited) return say("I don't read edits. Text me again.");
    if (!own) return say(FORWARDED);
    if (!text) return say("I only read texts.");
    if (text.length > 300) return say("That's a lot. Just tell me who and how much.");
    if (again) return say(linked ? "Start over in the app, and this chat comes along." : "Wait for this one to land first.");
    if (/^\/unlink\b/i.test(text)) return say("This chat isn't linked to the app.");
    if (/^\/(start|help)\b/i.test(text)) return say(side === "leo" ? EXAMPLE : "I'll text you when money lands.");
    void api("sendChatAction", { chat_id: c.id, action: "typing" }).catch(() => {});
    // a yes is to the last thing Penny asked. If that was not this payment, it is read back again.
    await demo.text(s, side, text, (draft) => c.reads[readBack] === draft && !aboutCode, { via: "telegram" });
  }

  const NO_CODE = "That code doesn't work. It lasts ten minutes and works once. Get a new one in the app.";

  /** A code from the app. It is only asked about here: `joined` puts the chat on that account. */
  async function join(c: Chat, code: string) {
    await follow(c);
    const now = Date.now();
    c.wrong = c.wrong.filter((t) => now - t < HOUR);
    if (c.wrong.length >= WRONG_CODES) return void await send(c.id, "That's too many tries. Give it an hour.");
    if (!demo.codeWorks(code)) {
      c.wrong.push(now);
      return void await send(c.id, NO_CODE);
    }
    const before = c.joining;
    const { message_id } = await send(c.id, "This puts an app account in this chat. Whoever has that app sees what you text here. Is it yours?",
      [[{ text: "Not now", callback_data: "not mine" }, { text: "It's mine", callback_data: "mine", style: "success" }]]);
    c.joining = { code, message: message_id, open: true };
    if (before?.open) await takeButtons(c.id, { buttons: before.message });
  }

  async function joined(c: Chat, mine: boolean, name: string) {
    const { code, message } = c.joining!, at = await follow(c);
    // they still have to hear how it ended
    if (mine && at && !at.linked && demo.moving(at.s)) return void await send(c.id, "Wait for this one to land first.");
    c.joining!.open = false;
    await takeButtons(c.id, { buttons: message });
    if (!mine) return void await send(c.id, "Okay, nothing changed.");
    const before = c.asked, on = demo.link(code, c.id, name || "Telegram");
    if (!on) return void await send(c.id, NO_CODE);
    face(c, on);
    save(c);
    await takeButtons(c.id, before);
    await send(c.id, on.side === "leo"
      ? `Linked. You have ${usd(on.s.account.balance)}, the same money as in the app.`
      : "Linked. You're Maya now. I'll text you when money lands.");
  }

  async function once(c: Chat, line: string) {
    if (Date.now() - c.told < 60_000) return;
    c.told = Date.now();
    await send(c.id, line);
  }

  function tidy() {
    if (chats.size < 500) return;
    for (const [id, c] of chats) if (!c.queued && Date.now() - (c.recent.at(-1) ?? 0) > HOUR) chats.delete(id);
  }

  // ---------- whatever changes on an account, its chats hear of it ----------

  demo.watch((s) => {
    groups.changed(s);
    const on = new Set([s.linked.leo?.chat, s.linked.maya?.chat]);
    // a chat that has been quiet may not be in memory, and can still be paid
    const own = /^tg(\d+)$/.exec(s.from ?? "")?.[1];
    if (own && keep.get<Kept>(kind, own)?.at?.session === s.id) on.add(Number(own));
    for (const c of chats.values()) if (c.at?.session === s.id) on.add(c.id);
    for (const id of on) if (id != null) { const c = chatOf(id); void queue(c, () => show(c)); }
  });
  // after a restart: say what happened while nobody could
  for (const [id, k] of keep.all<Kept>(kind)) {
    const c = live(k);
    if (c.who) people.set(c.id, c.who);
    if (!where(c)) {
      // no account, but still being asked about a code, or guessing at them
      if (!c.wrong.some((t) => Date.now() - t < HOUR) && !(c.joining?.open && demo.codeWorks(c.joining.code))) keep.drop(kind, id);
      continue;
    }
    chats.set(c.id, c);
    void queue(c, () => show(c));
  }

  return {
    receive,
    /** For tests: until nothing is left to do. */
    quiet: async () => { do await new Promise((r) => setTimeout(r, 1)); while (groups.busy() || [...chats.values()].some((c) => c.queued || (where(c) && demo.moving(where(c)!.s)))); },
  };
}
