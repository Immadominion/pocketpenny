/* Penny in Telegram. Each private chat is its own Leo, with an account of its own.
   This only carries words and taps across: what they mean, and whether money may
   move, is decided in lib/brain like everywhere else.

   What can approve a payment here:
   - Yes, tapped under the read-back it belongs to, found by that message's number;
   - a yes the person typed themselves, after the read-back was in their chat.
   A forward, an edit, a picture, a group or an old text never can. */

import { FORWARDED } from "../brain/brain.ts";
import { EXAMPLE, list } from "../brain/say.ts";
import { isBusy, START, type Demo, type Line, type Session } from "../demo/demo.ts";
import { eur, usd } from "../money.ts";
import { PEOPLE } from "../people.ts";
import type { Api } from "./api.ts";

type Who = { id: number; is_bot: boolean; first_name?: string };
type Where = { id: number; type: string };
export type Message = { message_id: number; date: number; chat: Where; from?: Who; text?: string; forward_origin?: object; via_bot?: object };
export type Update = {
  update_id: number;
  message?: Message;
  edited_message?: Message;
  callback_query?: { id: string; from: Who; data?: string; message?: { message_id: number; chat: Where } };
};
export const WANTED = ["message", "edited_message", "callback_query"];

type MoneyLine = Extract<Line, { kind: "money" }>;
type Chat = {
  id: number;
  session?: Session;
  /** how far into the session's lines this chat has been shown */
  shown: number;
  money: Map<number, { message: number; text: string }>;
  /** which payment each read-back was about */
  reads: Map<number, string>;
  /** the first read-back of the waiting payment, and the one that has the buttons now */
  asked?: { draft: string; first: number; buttons: number };
  /** everything in a chat happens one after another, starting over included */
  work: Promise<void>;
  queued: number;
  /** when they last wrote, for counting how much */
  recent: number[];
  /** when Penny last said she was away, or to slow down */
  told: number;
};

const LATE = 5 * 60;
const IDLE = 2 * 3_600_000;
/** texts and taps a minute from one person */
const A_MINUTE = 30;
const AWAY = "I was away for a bit. Say that again?";
const SLOW = "Slow down a little. Try me again in a minute.";
const BUSY = "A lot of people are trying me right now. Come back in a few minutes.";

export function createBot(demo: Demo, api: Api) {
  const chats = new Map<number, Chat>();
  const send = (chat: number, text: string, buttons?: object[][]) =>
    api<{ message_id: number }>("sendMessage", {
      chat_id: chat, text, link_preview_options: { is_disabled: true }, ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    });

  const hello = (name: string) =>
    `Hi${name ? ` ${name}` : ""}. You have ${usd(START)} of test money. You can pay ${list(PEOPLE.map((p) => p.name))}. Like: send maya 20 for dinner.`;

  /** A new account. Nothing from before can reach it: not a button, not a read-back. */
  function begin(chat: Chat, greeting?: string) {
    const session = demo.open(`tg${chat.id}`, chat.session, { hello: greeting, changed: () => void queue(chat, () => show(chat)) });
    Object.assign(chat, { session, shown: 0, money: new Map(), reads: new Map(), asked: undefined });
    return session;
  }

  /** One thing at a time in each chat, in the order it came. */
  function queue(chat: Chat, job: () => Promise<unknown>): Promise<void> {
    chat.queued++;
    chat.work = chat.work.then(job).then(() => {}, (e) => console.error("penny on telegram:", e instanceof Error ? e.message : "failed"))
      .finally(() => { chat.queued--; });
    return chat.work;
  }

  // ---------- what Penny says ----------

  async function show(chat: Chat) {
    const s = chat.session!;
    while (chat.shown < s.leo.length) {
      const line = s.leo[chat.shown++];
      if (line.kind === "money") {
        const text = sending(line);
        chat.money.set(line.id, { text, message: (await send(chat.id, text, receipt(line))).message_id });
      } else if (line.from === "penny") {
        const draft = s.account.draft;
        const asks = line.asks && line.asks === draft?.id && draft.needs === "yes" ? line.asks : undefined;
        const { message_id } = await send(chat.id, line.text, asks ? [[{ text: "Not now", callback_data: "no" }, { text: "Yes", callback_data: "yes", style: "success" }]] : undefined);
        if (asks) {
          chat.reads.set(message_id, asks);
          await takeButtons(chat.id, chat.asked);
          chat.asked = { draft: asks, first: chat.asked?.draft === asks ? chat.asked.first : message_id, buttons: message_id };
        }
      }
    }
    if (chat.asked && chat.asked.draft !== s.account.draft?.id) { await takeButtons(chat.id, chat.asked); chat.asked = undefined; }
    for (const line of s.leo) {
      const was = line.kind === "money" ? chat.money.get(line.id) : undefined;
      if (!was || line.kind !== "money" || sending(line) === was.text) continue;
      was.text = sending(line);
      const buttons = receipt(line);
      await api("editMessageText", { chat_id: chat.id, message_id: was.message, text: was.text, ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}) });
    }
  }

  /** Yes only ever sits under the newest read-back. Even if this fails, an old one does nothing. */
  const takeButtons = async (chat: number, asked: Chat["asked"]) => {
    if (asked) await api("editMessageReplyMarkup", { chat_id: chat, message_id: asked.buttons }).catch(() => {});
  };

  function sending(l: MoneyLine): string {
    const note = l.note ? ` for ${l.note}` : "", what = `${usd(l.cents)} to ${l.name}${note}`;
    if (l.status === "landed") return `You sent ${l.name} ${usd(l.cents)}${note}.${l.eurCents != null ? ` ${l.name} got ${eur(l.eurCents)}.` : ""}`;
    if (l.status === "failed") return `Not sent: ${what}.`;
    return `${l.status === "unsure" ? "Still on its way" : "Sending"}: ${what}.`;
  }
  const receipt = (l: MoneyLine) => (l.status === "landed" && l.receipt ? [[{ text: "Receipt", url: l.receipt }]] : undefined);

  // ---------- what people say ----------

  function receive(u: Update) {
    const tap = u.callback_query, message = u.message ?? u.edited_message;
    const from = tap?.from ?? message?.from, where = tap?.message?.chat ?? message?.chat;
    // only a person, alone with Penny
    if (!from || from.is_bot || where?.type !== "private" || where.id !== from.id) return;
    const text = message?.text?.trim() ?? "";
    // Telegram also calls it an edit when a shared place moves
    if (u.edited_message && !text) return;
    tidy();
    let c = chats.get(from.id);
    if (!c) chats.set(from.id, c = { id: from.id, shown: 0, money: new Map(), reads: new Map(), work: Promise.resolve(), queued: 0, recent: [], told: 0 });
    const chat = c, now = Date.now();
    chat.recent = [...chat.recent.filter((t) => now - t < 60_000), now].slice(-A_MINUTE - 1);
    if (chat.recent.length > A_MINUTE || chat.queued > 60) return void once(chat, SLOW).catch(() => {});
    void queue(chat, async () => {
      try { await (tap ? onTap(chat, tap) : onMessage(chat, message!, text, !!u.edited_message)); }
      catch (e) {
        if (!isBusy(e)) throw e;
        await once(chat, chat.session ? SLOW : BUSY);
      }
    });
  }

  const current = (c: Chat) => c.session && demo.find(c.session.id);

  async function onTap(c: Chat, tap: NonNullable<Update["callback_query"]>) {
    // Telegram refuses to answer a tap that has been lying around, so then it does not count
    const fresh = await api("answerCallbackQuery", { callback_query_id: tap.id }).then(() => true, () => false);
    if (!fresh) return once(c, AWAY);
    const s = current(c) ?? begin(c);
    if (tap.data === "yes" || tap.data === "no") demo.button(s, tap.data, c.reads.get(tap.message!.message_id) ?? "old");
  }

  async function onMessage(c: Chat, m: Message, text: string, edited: boolean) {
    // sent while Penny was off: nobody expects it to count now
    if (!edited && Date.now() / 1_000 - m.date > LATE) return once(c, AWAY);
    const own = !edited && !m.forward_origin && !m.via_bot, again = own && /^\/new\b/i.test(text);
    let s = current(c);
    if (!s || (again && !s.moving)) {
      // how the last payment ended is told before its chat is left behind
      if (s) await show(c);
      const before = c.asked, greet = own && /^\/(start|new)\b/i.test(text);
      s = begin(c, greet ? hello(firstName(m.from!)) : undefined);
      await takeButtons(c.id, before);
      if (greet) return;
    }
    if (edited) return demo.other(s, "I don't read edits. Text me again.");
    if (!own) return demo.other(s, FORWARDED);
    if (!text) return demo.other(s, "I only read texts.");
    if (text.length > 300) return demo.other(s, "That's a lot. Just tell me who and how much.");
    if (again) return demo.other(s, "Wait for this one to land first.");
    if (/^\/(start|help)\b/i.test(text)) return demo.other(s, EXAMPLE);
    void api("sendChatAction", { chat_id: c.id, action: "typing" }).catch(() => {});
    await demo.text(s, "leo", text, (draft) => c.asked?.draft === draft && m.message_id > c.asked.first);
  }

  async function once(c: Chat, line: string) {
    if (Date.now() - c.told < 60_000) return;
    c.told = Date.now();
    await send(c.id, line);
  }

  function tidy() {
    if (chats.size < 500) return;
    for (const [id, c] of chats) if (!c.queued && !c.session?.moving && Date.now() - (c.recent.at(-1) ?? 0) > IDLE) chats.delete(id);
  }

  return { receive, quiet: async () => { for (const c of chats.values()) while (c.queued || c.session?.moving) await new Promise((r) => setTimeout(r, 1)); } };
}

const firstName = (w: Who) => (w.first_name ?? "").replace(/[^\p{L}\p{M}\p{N} '’-]/gu, "").trim().slice(0, 30);
