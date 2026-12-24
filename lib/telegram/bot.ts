/* Penny in Telegram, in a private chat. What she does in a group is in group.ts, and
   what is the same in every chat app is in lib/chat/chats.ts. This part knows
   Telegram: its messages, its buttons, and who somebody is there.

   What can approve a payment here:
   - Yes, tapped under the read-back it belongs to, found by that message's number;
   - a yes the person typed themselves, after the read-back was in their chat.
   A forward, an edit, a picture or an old text never can, and neither can anything
   said in a group: a payment asked for there is approved there. A code from the app
   takes a press of "It's mine". Typing never does. */

import { AWAY, createChats, LATE, type Chat, type Under, type Way } from "../chat/chats.ts";
import type { Demo } from "../demo/demo.ts";
import type { Keep } from "../keep.ts";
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

/** `app` is where the app lives, once it has an address a phone can open. `kind` keeps two bots' chats apart.
    `me` is the bot's own username, once Telegram has said it. */
export function createBot(demo: Demo, api: Api, keep: Keep, { app, kind = "telegram chat", me = () => undefined }: { app?: string; kind?: string; me?: () => string | undefined } = {}) {
  type C = Chat<number, Who>;
  const people = new Map<number, Who>();

  function buttons({ ask, link, group }: Under = {}) {
    const yes = ask && [{ text: "Not now", callback_data: ask === "yes" ? "no" : "not mine" }, { text: ask === "yes" ? "Yes" : "It's mine", callback_data: ask, style: "success" }];
    const row = yes ?? (link ? [link] : group && me() ? [{ text: "Add me to a group", url: `https://t.me/${me()}?startgroup=hi` }] : undefined);
    return row ? { reply_markup: { inline_keyboard: [row] } } : {};
  }
  /** Message numbers go up in a chat, whoever writes, so a message's number is its place. */
  const way: Way<number> = {
    via: "telegram", app: "Telegram", from: "tg",
    owns: (id) => typeof id === "number",
    send: async (chat, text, under) =>
      (await api<{ message_id: number }>("sendMessage", { chat_id: chat, text, link_preview_options: { is_disabled: true }, ...buttons(under) })).message_id,
    final: (e) => e instanceof TelegramSaid && e.code !== 0 && e.code < 500,
    why: (e) => (e instanceof Error ? e.message : "failed"),
    change: (chat, place, text, under) => api("editMessageText", { chat_id: chat, message_id: place, text, ...buttons(under) }),
    clear: (chat, place) => api("editMessageReplyMarkup", { chat_id: chat, message_id: place }),
    typing: (chat) => api("sendChatAction", { chat_id: chat, action: "typing" }),
    isItYours: "Is it yours?",
    notByYes: "Tap a button for that one.",
  };
  const chats = createChats<number, Who>(demo, keep, way, { app, kind });

  const groups = createGroups({
    demo, api, keep, kind: `${kind} group`, me, people,
    account: (id) => (chats.has(id) ? chats.where(chats.chatOf(id)) : undefined),
  });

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
    let had: ReturnType<typeof chats.where>, was: Who | undefined;
    return chats.take(from.id, async (c) => {
      had = chats.where(c);
      was = c.who;
      c.who = from;
      people.set(from.id, from);
      try { await (tap ? onTap(c, tap) : onMessage(c, message!, text, !!u.edited_message)); }
      finally {
        // somebody in a group may have been waiting for this
        if (chats.where(c)?.side === "leo" && (had?.side !== "leo" || was?.username !== from.username)) groups.opened(from);
      }
    });
  }

  async function onTap(c: C, tap: NonNullable<Update["callback_query"]>) {
    // Telegram refuses to answer a tap that has been lying around, so then it does not count
    const fresh = await api("answerCallbackQuery", { callback_query_id: tap.id }).then(() => true, () => false);
    if (!fresh) return chats.once(c, AWAY);
    if (tap.data === "mine" || tap.data === "not mine") {
      if (c.joining?.open && c.joining.message === tap.message!.message_id) await chats.joined(c, tap.data === "mine", firstName(tap.from));
      return;
    }
    const at = await chats.follow(c);
    if (at?.side === "maya") return;
    if (!at && demo.byInvitation) return;
    const s = at?.s ?? chats.begin(c);
    if (tap.data === "yes" || tap.data === "no") demo.button(s, tap.data, c.reads[tap.message!.message_id] ?? "old", "telegram");
  }

  async function onMessage(c: C, m: Message, text: string, edited: boolean) {
    const own = !edited && !m.forward_origin && !m.via_bot, at = m.date * 1_000;
    if (own && /^\/group\b/i.test(text) && Date.now() - at <= LATE) {
      await chats.follow(c);
      return void await way.send(c.id, "Add me to a group and pay anyone there. Reply to them with /pay 10.", { group: true });
    }
    const does = (["start", "new", "help", "unlink"] as const).find((word) => new RegExp(`^/${word}\\b`, "i").test(text));
    await chats.hear(c, { place: m.message_id, at, text, name: firstName(m.from!), own, edited, does });
  }

  demo.watch(groups.changed);
  chats.wake((c) => { if (c.who) people.set(c.id, c.who); });

  return {
    receive,
    /** For tests: until nothing is left to do. */
    quiet: async () => { do await new Promise((r) => setTimeout(r, 1)); while (groups.busy() || chats.busy()); },
  };
}
