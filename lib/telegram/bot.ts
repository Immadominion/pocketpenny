/* Pocketpenny in Telegram, in a private chat. What it does in a group is in group.ts, and
   what is the same in every chat app is in lib/chat/chats.ts. This part knows
   Telegram: its messages, its buttons, and who somebody is there.

   What can approve a payment here:
   - Yes, tapped under the read-back it belongs to, found by that message's number;
   - a yes the person typed themselves, after the read-back was in their chat.
   A forward, an edit, a picture or an old text never can, and neither can anything
   said in a group: a payment asked for there is approved there. A code from the app
   takes a press of "It's mine". Typing never does.

   Telegram also says who is writing, so this is where somebody shows that a username is
   theirs. They get a ticket for it, and it only ever goes into their own chat. Never to the
   browser that sent them here: anybody can send somebody else a link to press Start on. */

import { AWAY, createChats, LATE, type Chat, type Under, type Way } from "../chat/chats.ts";
import type { Accounts } from "../accounts/accounts.ts";
import { often } from "../accounts/often.ts";
import type { Usernames } from "../accounts/usernames.ts";
import type { Held } from "../brain/brain.ts";
import { handleOf, inWords, type Handle } from "../handles.ts";
import type { Keep } from "../keep.ts";
import { both, pennies } from "../money.ts";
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
  /** we were added somewhere, or taken out */
  my_chat_member?: { chat: Where; old_chat_member: { status: string }; new_chat_member: { status: string } };
};
export const WANTED = ["message", "edited_message", "callback_query", "my_chat_member"];

/** What Telegram calls somebody now. Null: they have no username. Undefined: it would not say. */
export async function calledNow(api: Api, id: number): Promise<{ first_name?: string; username: string | null } | undefined> {
  try { const c = await api<{ first_name?: string; username?: string }>("getChat", { chat_id: id }, 6); return { first_name: c.first_name, username: c.username ?? null }; }
  catch { return undefined; }
}
/** What the app's links end in after "?start=": "in", or the code of the money they came for. */
const startOf = (text: string) => /^\/start\s+(?:in|c_([\w-]{8,60}))$/.exec(text);
/** We only write to somebody first when money waits for them, and not more often than this. */
const TOLD_AN_HOUR = 5;
type Names = Pick<Usernames, "nowCalled" | "take" | "links" | "waiting" | "codeFor">;

/** `app` is where the app lives, once it has an address a phone can open. `kind` keeps two bots' chats apart.
    `me` is the bot's own username, once Telegram has said it. `names` knows whose username is whose, and `site` is where money is claimed. */
export function createBot(accounts: Accounts, api: Api, keep: Keep, { app, kind = "telegram chat", me = () => undefined, names, site = "", open }: {
  app?: string; kind?: string; me?: () => string | undefined; names?: Names; site?: string; open?: boolean;
} = {}) {
  type C = Chat<number, Who>;
  const people = new Map<number, Who>();

  function buttons({ ask, link, group }: Under = {}) {
    const yes = ask && [{ text: "Not now", callback_data: ask === "yes" ? "no" : "not mine" }, { text: ask === "yes" ? "Yes" : "It's mine", callback_data: ask, style: "success" }];
    const row = yes ?? (link ? [link] : group && me() ? [{ text: "Add me to a group", url: `https://t.me/${me()}?startgroup=hi` }] : undefined);
    return row ? { reply_markup: { inline_keyboard: [row] } } : {};
  }
  /** Message numbers go up in a chat, whoever writes, so a message's number is its place. */
  const way: Way<number> = {
    via: "telegram", app: "Telegram",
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
  const chats = createChats<number, Who>(accounts, keep, way, { app, kind, open, greet: async (c, m) => !!names && greet(c, startOf(m.text)) });

  const groups = createGroups({
    accounts, api, keep, kind: `${kind} group`, me, people,
    account: (id) => (chats.has(id) ? chats.where(chats.chatOf(id)) : undefined),
  });

  // ---------- somebody whose username money waits for ----------

  /** The chat we have with whoever had this username when they last wrote. */
  const MET = `${kind} name`, tooOften = often(TOLD_AN_HOUR, 3_600_000);
  const theirs = (who: Who): Handle | null => (who.username ? handleOf("telegram", who.username) : null);
  function meets(who: Who) {
    const h = names && theirs(who);
    if (h && keep.get<number>(MET, h.name) !== who.id) keep.put(MET, h.name, who.id);
  }
  /** Says what waits for them, with a way to get it that is good for them alone. False when they have no reason to be here. */
  async function greet(c: C, start: RegExpExecArray | null): Promise<boolean> {
    const who = c.who!, h = theirs(who), waits = h ? names!.waiting(h) : [], hello = `Hello ${firstName(who) || "there"}.`;
    if (!start && !waits.length) return false;
    if (!h) return !!await chats.put(c, `${hello} You need a username first. Pick one in Telegram's settings, then come back and text me.`);
    const lines = waits.slice(0, 5).map((w) => `${w.from} sent you ${both(w.cents)}${w.note ? ` for ${w.note}` : ""}.`), all = waits.reduce((sum, w) => sum + w.cents, 0);
    const code = start?.[1] ?? names!.codeFor(h);
    await offer(c, `${hello} ${lines.join(" ") || "Tap to go on."}`, waits.length ? `Get my ${pennies(all)}` : "Go on", `${site}/claim#in=${names!.links.make({ ...h, uid: `${who.id}` })}${code ? `&c=${code}` : ""}`);
    return true;
  }
  /** Telegram takes no button that leads to an address without https, such as your own machine's. */
  const offer = (c: C, text: string, button: string, url: string) => (url.startsWith("https://") ? chats.put(c, text, { link: { text: button, url } }) : chats.put(c, `${text}\n${url}`));
  /** In a chat that is on an account, there is nothing left to show: the chat is theirs, and so is the account. */
  function already(c: C): string {
    const h = theirs(c.who!), s = chats.where(c)!;
    if (!h) return "You need a username first. Pick one in Telegram's settings.";
    return names!.take(s, { ...h, uid: `${c.id}` }) ?? `${inWords(h)} is yours here. Anyone can pay you by it.`;
  }

  /** Money was set aside for somebody. When we have a chat with them, they hear it from us. */
  async function tellThem(by: Parameters<Parameters<Accounts["whenHeld"]>[0]>[0], h: Held) {
    const id = keep.get<number>(MET, h.to.name);
    if (!id) return;
    // the username may be somebody else's since they wrote, and then this is not for them
    const now = await calledNow(api, id);
    if (!now) return;
    names!.nowCalled("telegram", `${id}`, now.username);
    if (now.username?.toLowerCase() !== h.to.name) return keep.drop(MET, h.to.name);
    const c = chats.chatOf(id);
    await chats.queue(c, async () => {
      if (!by.account.held.some((x) => x.id === h.id)) return;
      c.who = { ...c.who, id, is_bot: false, first_name: now.first_name, username: now.username! };
      if (chats.where(c)) return void already(c);
      if (!tooOften(`${id}`) && await greet(c, null)) accounts.told(by, h.id);
    });
  }
  if (names) accounts.whenHeld((s, h) => { if (h.to.app === "telegram") void tellThem(s, h).catch((e) => console.error("pocketpenny on telegram:", way.why(e))); });

  /** Settles once whatever they sent has been dealt with. */
  function receive(u: Update): Promise<void> {
    const tap = u.callback_query, message = u.message ?? u.edited_message, done = Promise.resolve();
    const from = tap?.from ?? message?.from, place = tap?.message?.chat ?? message?.chat ?? u.my_chat_member?.chat;
    // what waited for us while we were away says what they were called then
    if (from && !from.is_bot && message && Date.now() / 1_000 - message.date < 120) names?.nowCalled("telegram", `${from.id}`, from.username);
    if (place?.type === "group" || place?.type === "supergroup") return groups.receive(u);
    // only a person, alone with us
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
      meets(from);
      try { await (tap ? onTap(c, tap) : onMessage(c, message!, text, !!u.edited_message)); }
      finally {
        // somebody in a group may have been waiting for this
        if (chats.where(c) && (!had || was?.username !== from.username)) groups.opened(from);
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
    const s = await chats.follow(c);
    if (s && (tap.data === "yes" || tap.data === "no")) accounts.button(s, tap.data, c.reads[tap.message!.message_id] ?? "old", "telegram");
  }

  async function onMessage(c: C, m: Message, text: string, edited: boolean) {
    const own = !edited && !m.forward_origin && !m.via_bot, at = m.date * 1_000;
    if (own && /^\/group\b/i.test(text) && Date.now() - at <= LATE) {
      await chats.follow(c);
      return void await way.send(c.id, "Add me to a group and pay anyone there. Reply to them with /pay 10.", { group: true });
    }
    if (own && names && startOf(text) && Date.now() - at <= LATE) {
      const s = await chats.follow(c);
      if (s) return accounts.other(s, already(c), "telegram");
    }
    const does = (["start", "help", "unlink"] as const).find((word) => new RegExp(`^/${word}\\b`, "i").test(text));
    await chats.hear(c, { place: m.message_id, at, text, name: firstName(m.from!), own, edited, does });
  }

  accounts.watch(groups.changed);
  chats.wake((c) => { if (c.who) people.set(c.id, c.who); });

  return {
    receive,
    /** For tests: until nothing is left to do. */
    quiet: async () => { do await new Promise((r) => setTimeout(r, 1)); while (groups.busy() || chats.busy()); },
  };
}
