// Real people paying each other in a group. Everybody here is pretend, and so is Telegram, but it keeps
// Telegram's rules: with privacy mode on, a bot only hears commands and replies to its own messages.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { Money } from "../accounts/accounts.ts";
import { inMemory, type Keep } from "../keep.ts";
import type { Order, Result } from "../pay/send.ts";
import { meet, pretend, RECEIPT } from "../pretend.ts";
import { TelegramSaid, type Api } from "./api.ts";
import { createBot, type Entity, type Message, type Update, type Who } from "./bot.ts";
import { GOOD_FOR } from "./group.ts";

type Button = { text: string; url?: string; callback_data?: string };
type Said = { id: number; chat: number; text: string; buttons: Button[]; hint?: string; reply?: number; entities?: Entity[]; from: Who; m?: Message };

const BOT: Who = { id: 99, is_bot: true, first_name: "Pocketpenny", username: "pretend_pennywise" };
const joel: Who = { id: 1, is_bot: false, first_name: "Joel", username: "joel" };
const ada: Who = { id: 2, is_bot: false, first_name: "Ada", last_name: "Obi", username: "ada_o" };
const ben: Who = { id: 3, is_bot: false, first_name: "Ben", last_name: "Hill" };
const kim: Who = { id: 4, is_bot: false, first_name: "Kim", username: "kim" };
const GROUP = -100;
const LINK = "https://t.me/pretend_pennywise?start=group";

/** What outlives a restart: Telegram, the network, and the disk. */
function world() {
  return {
    all: [] as Said[], next: 1, update: 1, keep: inMemory() as Keep, paid: [] as string[], landed: new Map<string, Result>(),
    notices: [] as string[], members: new Map<number, { user: Who; status: string }>([joel, ada, ben, kim].map((user) => [user.id, { user, status: "member" }])),
  };
}
type World = ReturnType<typeof world>;

function telegram(w: World = world(), over: Partial<Money> = {}, rules: Partial<Record<string, (p: any) => unknown>> = {}) {
  const at = (p: { chat_id: number; message_id: number }) => {
    const m = w.all.find((x) => x.chat === p.chat_id && x.id === p.message_id);
    if (!m) throw new TelegramSaid(400, "Bad Request: message to edit not found");
    return m;
  };
  const api = (async (method: string, p: any) => {
    const ruled = rules[method]?.(p);
    if (ruled !== undefined) return ruled;
    if (method === "sendMessage") {
      const m: Said = { id: w.next++, chat: p.chat_id, text: p.text, buttons: p.reply_markup?.inline_keyboard?.flat() ?? [], hint: p.reply_markup?.input_field_placeholder, reply: p.reply_parameters?.message_id, entities: p.entities, from: BOT };
      w.all.push(m);
      return { message_id: m.id };
    }
    if (method === "editMessageText") Object.assign(at(p), { text: p.text, buttons: p.reply_markup?.inline_keyboard?.flat() ?? [] });
    if (method === "editMessageReplyMarkup") at(p).buttons = p.reply_markup?.inline_keyboard?.flat() ?? [];
    if (method === "answerCallbackQuery" && p.text) w.notices.push(p.text);
    if (method === "getChatMember") {
      const m = w.members.get(p.user_id);
      if (!m) throw new TelegramSaid(400, "Bad Request: user not found");
      return m;
    }
    return true;
  }) as Api;
  const { accounts, enroll } = pretend({
    begun: (id) => w.landed.has(id), carryOn: async (_from, o) => w.landed.get(o.id)!,
    sendOnYes: async (_from, o: Order): Promise<Result> => {
      w.paid.push(`${o.cents} to ${o.to.slice(2)}`);
      const end: Result = { status: "landed", receipt: RECEIPT };
      w.landed.set(o.id, end);
      return end;
    },
    ...over,
  }, w.keep);
  const bot = createBot(accounts, api, w.keep, { me: () => "pretend_pennywise" });
  const give = (u: Omit<Update, "update_id">) => bot.receive({ update_id: w.update++, ...u });

  /** Marks @usernames the way Telegram does. A name without one is written [Ben](3). */
  function written(raw: string) {
    const entities: Entity[] = [];
    let text = "";
    for (const part of raw.split(/(\[[^\]]+\]\(\d+\)|@\w+|^\/\w+(?:@\w+)?)/)) {
      const picked = /^\[([^\]]+)\]\((\d+)\)$/.exec(part);
      if (picked) entities.push({ type: "text_mention", offset: text.length, length: picked[1].length, user: w.members.get(Number(picked[2]))!.user });
      else if (part.startsWith("@")) entities.push({ type: "mention", offset: text.length, length: part.length });
      text += picked ? picked[1] : part;
    }
    return { text, entities };
  }
  const t = {
    w, accounts, bot, give,
    /** Says something in the group. The bot gets it only when Telegram would pass it on. */
    drop(from: Who, raw: string, to?: Said, more: Partial<Message> = {}, chat = GROUP): Said {
      const { text, entities } = written(raw);
      const m: Message = {
        message_id: w.next++, date: Date.now() / 1_000, chat: { id: chat, type: chat < 0 ? "supergroup" : "private" }, from, text, entities,
        ...(to ? { reply_to_message: to.m ?? { message_id: to.id, date: 0, chat: { id: chat, type: "supergroup" }, from: to.from, text: to.text } } : {}), ...more,
      };
      const said: Said = { id: m.message_id, chat, text, buttons: [], from, m };
      // a command that names no bot goes to the bot that spoke last
      const last = w.all.findLast((x) => x.chat === chat && x.from.is_bot);
      w.all.push(said);
      const heard = chat > 0 || /^\/\w+@pretend_pennywise\b/.test(text) || (/^\/\w+(?!\w*@)/.test(text) && last?.from === BOT) || to?.from === BOT;
      if (heard) void give({ message: m });
      return said;
    },
    async say(from: Who, raw: string, to?: Said, more?: Partial<Message>, chat?: number): Promise<Said> { const said = t.drop(from, raw, to, more, chat); await bot.quiet(); return said; },
    tap: (from: Who, what: string, m: Said = t.last()): Promise<void> => t.data(from, m.buttons.find((b) => b.text === what)?.callback_data ?? "none", m),
    async data(from: Who, data: string, m: Said): Promise<void> {
      void give({ callback_query: { id: "q", from, data, message: { message_id: m.id, chat: { id: m.chat, type: m.chat < 0 ? "supergroup" : "private" } } } });
      await bot.quiet();
    },
    /** Opens an account with $100 in it, and texts the code from it in private. */
    async open(...who: Who[]) {
      for (const p of who) {
        await t.say(p, accounts.linkCode(enroll(p.first_name!, "USD", 10_000)).code, undefined, {}, p.id);
        await t.tap(p, "It's mine", t.last(p.id));
      }
    },
    from: (chat: number): Said[] => w.all.filter((m) => m.chat === chat && m.from === BOT),
    last: (chat = GROUP): Said => t.from(chat).at(-1)!,
    group: (): string[] => t.from(GROUP).map((m) => m.text),
    yeses: (): number => t.from(GROUP).filter((m) => m.buttons.some((b) => b.text === "Yes")).length,
    balance: (who: Who) => accounts.linkedTo(who.id)?.account.balance,
  };
  return t;
}

const aMinute = (tc: TestContext) => tc.mock.timers.tick(61_000);

test("a friend pays a friend: a reply, a read-back, a tap, and both are told", async () => {
  const t = telegram();
  await t.open(joel, ada);
  const lunch = await t.say(ada, "lunch was 10 each");
  assert.deepEqual(t.group(), [], "she does not hear people talking");
  const asked = await t.say(joel, "/pay@pretend_pennywise $10 for lunch", lunch);
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o) for lunch. Send it?");
  assert.equal(t.last().reply, asked.id);
  assert.deepEqual(t.last().buttons.map((b) => b.text), ["Not now", "Yes"]);
  assert.deepEqual(t.w.paid, []);
  await t.tap(joel, "Yes");
  // the same message, changed. No receipt: it would lead to what is in both accounts.
  assert.deepEqual(t.group(), ["Joel sent Ada 1,000 pennies ($10) for lunch."]);
  assert.deepEqual(t.last().buttons, []);
  assert.deepEqual(t.w.paid, ["1000 to ada"]);
  assert.equal(t.last(joel.id).text, "You sent Ada 1,000 pennies ($10) for lunch.");
  assert.equal(t.last(joel.id).buttons[0].text, "Receipt");
  assert.equal(t.last(ada.id).text, "@joel from a group sent you 1,000 pennies ($10) for lunch.");
  assert.deepEqual(t.last(ada.id).buttons, []);
  assert.deepEqual([t.balance(joel), t.balance(ada)], [9_000, 11_000]);
  await t.say(ada, "who paid me", undefined, {}, ada.id);
  assert.equal(t.last(ada.id).text, "@joel from a group sent you 1,000 pennies ($10) for lunch just now.");
  await t.say(ada, "how much do i have", undefined, {}, ada.id);
  assert.equal(t.last(ada.id).text, "You have 11,000 pennies ($110).");
});

test("a tip: a reply or a name, their usual unless an amount is said, and nothing goes without the tap", async () => {
  const t = telegram();
  await t.open(joel, ada);
  const hi = await t.say(ada, "hi");
  await t.say(joel, "/tip@pretend_pennywise", hi);
  assert.equal(t.last().text, "10 pennies to Ada (@ada_o). Send it?");
  assert.deepEqual(t.w.paid, []);
  await t.tap(joel, "Yes");
  assert.deepEqual([t.w.paid, t.last().text], [["10 to ada"], "Joel sent Ada 10 pennies."]);
  await t.say(joel, "/tip@pretend_pennywise 5", hi);
  assert.equal(t.last().text, "5 pennies to Ada (@ada_o). Send it?");
  await t.say(joel, "/tip@pretend_pennywise @ada_o");
  assert.equal(t.last().text, "10 pennies to Ada (@ada_o). Send it?");
});

test("/pay never guesses an amount, and a plain number there is pennies", async () => {
  const t = telegram();
  await t.open(joel, ada);
  const hi = await t.say(ada, "hi");
  await t.say(joel, "/pay@pretend_pennywise", hi);
  assert.equal(t.last().text, "How much for Ada?");
  await t.say(joel, "/pay@pretend_pennywise 10", hi);
  assert.equal(t.last().text, "10 pennies to Ada (@ada_o). Send it?");
  await t.say(joel, "/pay@pretend_pennywise $10", hi);
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o). Send it?");
  await t.say(joel, "/pay@pretend_pennywise 1,000", hi);
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o). Send it?");
  assert.deepEqual(t.w.paid, []);
});

test("by @username, by a marked name, and whatever order it comes in", async () => {
  const t = telegram();
  await t.open(joel, ada, ben);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o). Send it?");
  await t.say(joel, "/pay@pretend_pennywise $4.50 to [Benny](3) for the coffee with @kim and @nobody");
  assert.equal(t.last().text, "450 pennies ($4.50) to Ben Hill for the coffee with Kim and nobody. Send it?".replace("Kim", "kim"), "his own name, not the words the link was hidden under, and nobody in the note is pinged");
  const { entities, text } = t.last(), [link] = entities!;
  assert.deepEqual([text.slice(link.offset, link.offset + link.length), link.user!.id], ["Ben Hill", 3]);
  assert.equal(t.yeses(), 1, "asking for something else puts the first one away");
  await t.tap(joel, "Yes");
  assert.equal(t.last().text, "Joel sent Ben 450 pennies ($4.50) for the coffee with kim and nobody.");
  assert.equal(t.balance(ben), 10_450);
});

test("only the one who asked can answer, by a tap or a typed yes", async () => {
  const t = telegram();
  await t.open(joel, ada, kim);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const asked = t.last();
  await t.tap(ada, "Yes");
  await t.tap(kim, "Not now");
  assert.deepEqual(t.w.notices, ["Only Joel can answer this one.", "Only Joel can answer this one."]);
  await t.say(ada, "yes", asked);
  await t.say(kim, "no", asked);
  // the sender's own yes, but forwarded, through another bot, or as a channel
  await t.say(joel, "yes", asked, { forward_origin: { type: "user" } });
  await t.say(joel, "yes", asked, { via_bot: { id: 5 } });
  await t.say(joel, "yes", asked, { sender_chat: { id: -5 } });
  void t.give({ edited_message: { ...asked.m!, message_id: 77, date: Date.now() / 1_000, chat: { id: GROUP, type: "supergroup" }, from: joel, text: "yes", reply_to_message: { message_id: asked.id, date: 0, chat: { id: GROUP, type: "supergroup" }, from: BOT } } });
  // and a yes that is not a reply to it, even if it could be heard
  void t.give({ message: { message_id: 78, date: Date.now() / 1_000, chat: { id: GROUP, type: "supergroup" }, from: joel, text: "yes" } });
  // nor one in his own private chat
  await t.say(joel, "yes", undefined, {}, joel.id);
  assert.deepEqual(t.w.paid, []);
  assert.deepEqual(t.group(), ["1,000 pennies ($10) to Ada (@ada_o). Send it?"], "and the group heard nothing of it");
  await t.say(joel, "yh", asked);
  assert.equal(t.w.paid.length, 1);
  assert.deepEqual(t.group(), ["Joel sent Ada 1,000 pennies ($10)."]);
});

test("a yes is to the message it replies to, and a button to the payment it was made for", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $5");
  await t.tap(joel, "Not now");
  const done = t.last();
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  await t.say(joel, "yes", done);
  await t.data(joel, "yes something-else", t.last());
  await t.data(joel, "yes", t.last());
  assert.deepEqual([t.w.paid, t.yeses()], [[], 1]);
});

test("two people tapping at once, and one person tapping twice", async () => {
  const t = telegram();
  await t.open(joel, ada, kim);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const one = t.last();
  await t.say(kim, "/pay@pretend_pennywise @ada_o $5");
  const two = t.last();
  await Promise.all([t.tap(kim, "Yes", one), t.tap(joel, "Yes", one), t.tap(joel, "Yes", one), t.tap(kim, "Yes", two), t.tap(joel, "Yes", two)]);
  assert.deepEqual(t.w.paid.map((p) => p.split(" ")[0]).sort(), ["1000", "500"]);
  assert.deepEqual(t.group(), ["Joel sent Ada 1,000 pennies ($10).", "Kim sent Ada 500 pennies ($5)."]);
  assert.equal(t.balance(ada), 11_500);
});

test("two people paying each other at the same moment", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const one = t.last();
  await t.say(ada, "/pay@pretend_pennywise @joel $25");
  await Promise.all([t.tap(joel, "Yes", one), t.tap(ada, "Yes", t.last())]);
  assert.deepEqual([t.balance(joel), t.balance(ada)], [11_500, 8_500]);
});

test("somebody without an account: nothing is sent, and once they have one it is asked again", async () => {
  const t = telegram();
  await t.open(joel);
  const hi = await t.say(ada, "hi all");
  await t.say(joel, "/pay@pretend_pennywise $10", hi);
  assert.equal(t.last().text, "Ada (@ada_o) isn't on Pocketpenny yet, so nothing was sent.");
  assert.deepEqual(t.last().buttons, [{ text: "Open Pocketpenny", url: LINK }]);
  await t.say(joel, "yes", t.last());
  assert.deepEqual([t.w.paid, t.balance(joel)], [[], 10_000], "a yes to that is a yes to nothing");
  await t.open(ada);
  assert.equal(t.last().text, "Ada is here now. 1,000 pennies ($10) to Ada (@ada_o). Send it?");
  assert.deepEqual(t.w.paid, []);
  assert.deepEqual(t.from(GROUP)[0].buttons, [], "the invitation has done its job");
  await t.tap(ada, "Yes");
  assert.deepEqual(t.w.paid, []);
  await t.tap(joel, "Yes");
  assert.equal(t.group().at(-1), "Joel sent Ada 1,000 pennies ($10).");
});

test("the same by a @username nobody met, for the sender too, and only ever for that person", async () => {
  const t = telegram();
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10 for lunch");
  assert.equal(t.last().text, "You're not on Pocketpenny yet, so nothing was sent.");
  await t.open(joel);
  assert.equal(t.last().text, "@ada_o isn't on Pocketpenny yet, so nothing was sent.");
  await t.open(kim);
  assert.equal(t.from(GROUP).length, 2, "somebody else opening Pocketpenny is not Ada");
  await t.open(ada);
  assert.equal(t.last().text, "Ada is here now. 1,000 pennies ($10) to Ada (@ada_o) for lunch. Send it?");
  assert.deepEqual(t.w.paid, []);
});

test("opening Pocketpenny from outside the group gets nobody paid", async () => {
  const t = telegram();
  await t.open(joel);
  await t.say(joel, "/pay@pretend_pennywise @ada_0 $10");
  const mallory: Who = { id: 66, is_bot: false, first_name: "Ada", username: "ada_0" };
  t.w.members.set(66, { user: mallory, status: "left" });
  await t.open(mallory);
  assert.equal(t.last().text, "Ada (@ada_0) isn't in this group, so nothing was sent.");
  assert.equal(t.yeses(), 0);
  // and when Telegram will not say who is here, a @username is not enough
  t.w.members.delete(66);
  await t.say(joel, "/pay@pretend_pennywise @ada_0 $10");
  assert.equal(t.last().text, "I can't tell if Ada (@ada_0) is in this group. Reply to them with /pay instead.");
  assert.equal(t.yeses(), 0);
});

test("a name alone is asked about, until they have paid that person before", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise ada $10 for lunch");
  assert.equal(t.last().text, "Which ada? Type @ and pick them, or reply to them with /pay $10.");
  assert.equal(t.last().hint, "@name");
  await t.say(kim, "@kim", t.last());
  assert.equal(t.group().length, 1, "the question was not for Kim");
  await t.say(joel, "@ada_o", t.last());
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o) for lunch. Send it?");
  await t.tap(joel, "Yes");
  await t.say(joel, "/pay@pretend_pennywise ada $5");
  assert.equal(t.last().text, "500 pennies ($5) to Ada (@ada_o). Send it?");
  // one slip of the thumb is not a name
  await t.say(joel, "/pay@pretend_pennywise adda $5");
  assert.match(t.last().text, /^Which adda\?/);
  // Kim never paid her, so for Kim it is a question
  await t.open(kim);
  await t.say(kim, "/pay@pretend_pennywise ada $5");
  assert.match(t.last().text, /^Which ada\?/);
});

test("somebody takes the name of a friend: a name alone stops working, and the read-back shows who it is", async () => {
  const t = telegram();
  await t.open(joel, ada, ben);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  await t.tap(joel, "Yes");
  t.w.members.get(3)!.user = { ...ben, first_name: "Ada", last_name: undefined };
  await t.say(t.w.members.get(3)!.user, "/pay@pretend_pennywise");
  await t.say(joel, "/pay@pretend_pennywise ada $10");
  assert.match(t.last().text, /^Which Ada\?/);
  // the friend goes by another name now, so the old one is nobody's
  t.w.members.get(3)!.user = ben;
  await t.say(ben, "/pay@pretend_pennywise");
  t.w.members.get(2)!.user = { ...ada, first_name: "Queen" };
  await t.say(joel, "/pay@pretend_pennywise ada $10");
  assert.match(t.last().text, /^Which Ada\?/);
  assert.equal(t.w.paid.length, 1);
});

test("a @username that changed hands is not the person Pocketpenny met", async () => {
  const t = telegram();
  await t.open(joel, ada);
  t.w.members.get(2)!.user = { ...ada, username: "ada_new" };
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  assert.equal(t.last().text, "@ada_o isn't on Pocketpenny yet, so nothing was sent.");
  await t.say(joel, "/pay@pretend_pennywise @ada_new $10");
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_new). Send it?");
});

test("somebody who left cannot be paid, not even after the read-back", async () => {
  const t = telegram();
  await t.open(joel, ada);
  const hi = await t.say(ada, "hi");
  await t.say(joel, "/pay@pretend_pennywise $10", hi);
  const asked = t.last();
  t.w.members.get(2)!.status = "left";
  await t.tap(joel, "Yes", asked);
  assert.equal(asked.text, "Not sent: 1,000 pennies ($10) to Ada (@ada_o). Ada left the group.");
  await t.say(joel, "/pay@pretend_pennywise $10", hi);
  assert.equal(t.last().text, "Ada (@ada_o) isn't in this group, so nothing was sent.");
  assert.deepEqual(t.w.paid, []);
});

test("nothing about anybody's money is said in the group", async () => {
  const t = telegram();
  await t.open(joel, ada);
  for (const ask of ["how much do i have", "what's my limit", "who did i pay", "who paid me"]) {
    await t.say(joel, `/pay@pretend_pennywise ${ask}`);
    assert.equal(t.last().text, "Answered in our chat.");
    assert.deepEqual(t.last().buttons, [{ text: "Open Pocketpenny", url: "https://t.me/pretend_pennywise" }]);
  }
  assert.deepEqual(t.from(joel.id).slice(-4).map((m) => m.text), ["You have 10,000 pennies ($100).", "5,000 pennies ($50) more today on just a yes. Above that, Face ID.", "You haven't paid anyone yet.", "Nobody has paid you here yet."]);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $60");
  assert.equal(t.last().text, "Answered in our chat.");
  assert.equal(t.last(joel.id).text, "That's over your $50 a day. You can send 5,000 pennies ($50) today. I left the 6,000 pennies ($60) to Ada.");
  await t.say(ada, "/pay@pretend_pennywise @joel $900");
  assert.equal(t.last(ada.id).text, "You have 10,000 pennies ($100). I left the 90,000 pennies ($900) to Joel.");
  assert.equal(t.yeses(), 0);
  assert.ok(!t.group().some((line) => /You have|limit|a day|today|Face/.test(line)));
});

test("the limit is checked again at the yes, and is one limit for every group and the private chat", async () => {
  const t = telegram();
  await t.open(joel, ada);
  meet(t.accounts.linkedTo(joel.id)!, t.accounts.all().find((x) => x.me.name === "Dad")!);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $30");
  const asked = t.last();
  await t.say(joel, "send dad $40", undefined, {}, joel.id);
  await t.say(joel, "yes", undefined, {}, joel.id);
  await t.tap(joel, "Yes", asked);
  assert.equal(asked.text, "Not sent: 3,000 pennies ($30) to Ada (@ada_o).");
  assert.equal(t.last().text, "Answered in our chat.");
  assert.equal(t.last(joel.id).text, "That's over your $50 a day. You can send 1,000 pennies ($10) more today. I left the 3,000 pennies ($30) to Ada.");
  assert.deepEqual(t.w.paid, ["4000 to dad"]);
});

test("what waits in the private chat goes on waiting, and a yes in one place is not a yes in the other", async () => {
  const t = telegram();
  await t.open(joel, ada);
  meet(t.accounts.linkedTo(joel.id)!, t.accounts.all().find((x) => x.me.name === "Dad")!);
  await t.say(joel, "send dad $5", undefined, {}, joel.id);
  const dad = t.last(joel.id);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  await t.tap(joel, "Yes");
  assert.equal(t.w.paid.length, 1);
  assert.equal(t.w.paid[0], "1000 to ada");
  await t.tap(joel, "Yes", dad);
  assert.equal(t.w.paid[1], "500 to dad");
});

test("half a payment is finished by replying, and a read-back can be changed", async () => {
  const t = telegram();
  await t.open(joel, ada, ben);
  await t.say(joel, "/pay@pretend_pennywise");
  assert.deepEqual([t.last().text, t.last().hint], ["Who, and how much?", "@name 10 for lunch"]);
  await t.say(joel, "@ada_o", t.last());
  assert.equal(t.last().text, "How much for Ada?");
  await t.say(joel, "20 euros", t.last());
  assert.equal(t.last().text, "I send pennies, or dollars. How much for Ada?");
  await t.say(joel, "$10 for lunch", t.last());
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o) for lunch. Send it?");
  const first = t.last();
  await t.say(joel, "haha nice", first);
  await t.say(joel, "wait", first);
  assert.equal(t.last(), first);
  await t.say(joel, "actually make it 5", first);
  assert.equal(t.last().text, "500 pennies ($5) to Ada (@ada_o) for lunch. Send it?");
  assert.equal(t.yeses(), 1);
  await t.data(joel, `yes ${first.id}`, first);
  assert.equal(t.w.notices.at(-1), "That one's old, so I left it.");
  await t.say(joel, "no, [Ben](3)", t.last());
  assert.equal(t.last().text, "500 pennies ($5) to Ben Hill for lunch. Send it?");
  await t.tap(joel, "Not now");
  assert.equal(t.last().text, "Not sent: 500 pennies ($5) to Ben Hill for lunch.");
  assert.deepEqual([t.w.paid, t.yeses()], [[], 0]);
});

test("one person at a time, not oneself, and not a bot", async () => {
  const t = telegram();
  await t.open(joel, ada, ben);
  for (const [words, answer] of [
    ["@ada_o and [Ben](3) 10", "One person at a time here."], ["@ada_o 10 and [Ben](3) 5", "One person at a time here."],
    ["@ada_o and ben 10", "One person at a time here."], ["ben 10 @ada_o", "One person at a time here."], ["@ada_o 10 20", "I couldn't read that amount. How much for Ada?"],
    ["@joel 10", "That's you."], ["@pretend_pennywise 10", "That's a bot."],
  ]) {
    await t.say(joel, `/pay@pretend_pennywise ${words}`);
    assert.equal(t.last().text, answer, words);
  }
  assert.equal(t.yeses(), 0);
});

test("a reply that does not point at a person picks nobody", async () => {
  const t = telegram();
  await t.open(joel, ada, ben);
  const hi = await t.say(ada, "hi");
  const reply = async (m: Partial<Message>, more: Partial<Message> = {}) => {
    await t.say(joel, "/pay@pretend_pennywise $10", { ...hi, m: { ...hi.m!, ...m } }, more);
    return t.last().text;
  };
  assert.equal(await reply({ new_chat_members: [ben] } as object), "Who gets the 1,000 pennies ($10)?", "Ada let Ben in");
  assert.equal(await reply({ forum_topic_created: { name: "Food" } } as object), "Who gets the 1,000 pennies ($10)?", "Ada made this topic");
  assert.equal(await reply({ message_id: 500 }, { message_thread_id: 500, is_topic_message: true }), "Who gets the 1,000 pennies ($10)?");
  assert.equal(await reply({ sender_chat: { id: -5 } }), "Who gets the 1,000 pennies ($10)?", "a channel");
  assert.equal(await reply({ from: { id: 8, is_bot: true, first_name: "Quiz" } }), "Who gets the 1,000 pennies ($10)?");
  // a name that is not the name of whoever wrote it
  await t.say(joel, "/pay@pretend_pennywise ben $10", hi);
  assert.match(t.last().text, /^Which ben\?/);
  await t.say(joel, "/pay@pretend_pennywise ada $10", hi);
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o). Send it?");
});

test("forwards, edits, other bots' commands and old texts start nothing", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10", undefined, { forward_origin: { type: "user" } });
  await t.say({ id: 9, is_bot: true, first_name: "Bot" }, "/pay@pretend_pennywise @ada_o $10");
  void t.give({ message: { message_id: 90, date: Date.now() / 1_000, chat: { id: GROUP, type: "supergroup" }, from: joel, text: "/pay@other_bot @ada_o $10", entities: [{ type: "mention", offset: 15, length: 6 }] } });
  void t.give({ message: { message_id: 91, date: Date.now() / 1_000, chat: { id: GROUP, type: "supergroup" }, from: joel, text: "ada pays me 10 tomorrow, yes" } });
  await t.bot.quiet();
  assert.deepEqual(t.group(), []);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10", undefined, { date: Date.now() / 1_000 - 3_600 });
  await t.say(ada, "/pay@pretend_pennywise @joel $10", undefined, { date: Date.now() / 1_000 - 3_600 });
  assert.deepEqual(t.group(), ["I was away for a bit. Say that again?"], "once, not once each");
});

test("added to a group: one line, whatever else is sent along, and silence when she is taken out", async () => {
  const t = telegram();
  const member = (old: string, now: string) => t.give({ my_chat_member: { chat: { id: GROUP, type: "supergroup" }, old_chat_member: { status: old }, new_chat_member: { status: now } } });
  void member("left", "member");
  await t.say(joel, "/start@pretend_pennywise hi");
  void member("member", "administrator");
  await t.bot.quiet();
  assert.deepEqual(t.group(), ["Hi, I'm Pocketpenny. Reply to someone with /tip and they get your usual, or with /pay 10 and they get 10 pennies. 100 pennies make a dollar."]);
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const asked = t.last();
  void member("member", "kicked");
  await t.bot.quiet();
  await t.tap(joel, "Yes", asked);
  assert.deepEqual(t.w.paid, []);
  assert.equal(t.w.keep.all("telegram chat group").length, 0, "nothing about the group is kept");
});

test("somebody who will not stop asking, and a group that is too loud", async () => {
  const t = telegram();
  const crowd = Array.from({ length: 30 }, (_, i): Who => ({ id: 1_000 + i, is_bot: false, first_name: `P${i}` }));
  for (let i = 0; i < 40; i++) t.drop(joel, "/pay@pretend_pennywise");
  await t.bot.quiet();
  assert.equal(t.group().length, 8);
  await t.say(joel, "/pay@pretend_pennywise");
  await t.say(joel, "/pay@pretend_pennywise");
  assert.deepEqual(t.group().slice(8), ["Slow down a little. Try me again in a minute."], "said once");
  for (const p of crowd) t.drop(p, "/pay@pretend_pennywise");
  await t.bot.quiet();
  assert.equal(t.group().length, 14, "fourteen a minute at most, with room left for how payments end");
});

test("tapping a lot is not texting a lot, and a minute's rest is always enough", async (tc) => {
  tc.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const asked = t.last();
  for (let i = 0; i < 30; i++) await t.data(joel, "yes something-else", asked);
  assert.equal(t.w.notices.at(-1), "Slow down a little. Try me again in a minute.");
  await t.say(joel, "make it 5", asked);
  assert.equal(t.last().text, "500 pennies ($5) to Ada (@ada_o). Send it?");
  aMinute(tc);
  await t.tap(joel, "Yes");
  assert.equal(t.w.paid.length, 1);
});

test("a read-back nobody answered is over after ten minutes, and its Yes with it", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const asked = t.last(), kept = t.w.keep.all<{ orders: { at: number }[] }>("telegram chat group");
  // ten minutes pass while the server is off
  for (const [id, g] of kept) t.w.keep.put("telegram chat group", id, { ...g, orders: g.orders.map((o) => ({ ...o, at: o.at - GOOD_FOR })) });
  const later = telegram(t.w);
  await later.tap(joel, "Yes", asked);
  assert.deepEqual([t.w.paid, t.w.notices.at(-1)], [[], "That one's old, so I left it."]);
  await new Promise((r) => setTimeout(r, 80));
  await later.bot.quiet();
  assert.deepEqual([asked.text, asked.buttons], ["Not sent: 1,000 pennies ($10) to Ada (@ada_o).", []]);
});

test("a restart between the read-back and the yes changes nothing", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const again = telegram(t.w);
  await again.bot.quiet();
  await again.tap(ada, "Yes");
  await again.tap(joel, "Yes");
  await again.tap(joel, "Yes", t.last());
  assert.equal(t.w.paid.length, 1);
  assert.deepEqual([again.balance(joel), again.balance(ada)], [9_000, 11_000]);
  assert.deepEqual(t.group(), ["Joel sent Ada 1,000 pennies ($10)."]);
});

test("stopped while the money was moving, before or after it landed: paid once, and everybody hears once", async () => {
  for (const landed of [false, true]) {
    const w = world();
    let asked = 0;
    const first = telegram(w, { sendOnYes: (_v, o) => {
      asked++;
      // it reached the network just before the server stopped
      if (landed) { w.paid.push(`${o.cents} to ${o.to}`); w.landed.set(o.id, { status: "landed", receipt: "https://example.test/tx/1" }); }
      return new Promise<never>(() => {});
    } });
    await first.open(joel, ada);
    await first.say(joel, "/pay@pretend_pennywise @ada_o $10");
    const said = first.last();
    void first.give({ callback_query: { id: "q", from: joel, data: said.buttons[1].callback_data, message: { message_id: said.id, chat: { id: GROUP, type: "supergroup" } } } });
    while (!asked) await new Promise((r) => setTimeout(r, 1));
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(said.text, "Sending: 1,000 pennies ($10) to Ada (@ada_o).");
    const second = telegram(w);
    // the same tap comes again, because Telegram never heard that it arrived
    void second.give({ callback_query: { id: "q", from: joel, data: `yes ${w.keep.all<{ orders: { id: string }[] }>("telegram chat group")[0][1].orders[0].id}`, message: { message_id: said.id, chat: { id: GROUP, type: "supergroup" } } } });
    await second.bot.quiet();
    await second.bot.quiet();
    assert.equal(w.paid.length, 1);
    assert.deepEqual([second.balance(joel), second.balance(ada)], [9_000, 11_000]);
    assert.deepEqual(second.group(), ["Joel sent Ada 1,000 pennies ($10)."]);
    assert.equal(second.from(ada.id).filter((m) => m.text === "@joel from a group sent you 1,000 pennies ($10).").length, 1);
    const third = telegram(w);
    await third.bot.quiet();
    assert.deepEqual([third.balance(joel), third.balance(ada), third.group().length], [9_000, 11_000, 1]);
  }
});

test("the group gets a new id: the old Yes is worth nothing, and money on its way is still told", async () => {
  const w = world();
  let finish = () => {};
  const t = telegram(w, { sendOnYes: (_v, o) => new Promise((r) => { finish = () => { w.paid.push(`${o.cents}`); r({ status: "landed" }); }; }) });
  await t.open(joel, ada, kim);
  await t.say(kim, "/pay@pretend_pennywise @ada_o $5");
  const kims = t.last();
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const joels = t.last();
  void t.give({ callback_query: { id: "q", from: joel, data: joels.buttons[1].callback_data, message: { message_id: joels.id, chat: { id: GROUP, type: "group" } } } });
  await new Promise((r) => setTimeout(r, 10));
  // both sides of the move are told, in either order
  void t.give({ message: { message_id: 1, date: Date.now() / 1_000, chat: { id: -200, type: "supergroup" }, from: joel, migrate_from_chat_id: GROUP } });
  void t.give({ message: { message_id: 900, date: Date.now() / 1_000, chat: { id: GROUP, type: "group" }, from: joel, migrate_to_chat_id: -200 } });
  await new Promise((r) => setTimeout(r, 10));
  finish();
  await t.bot.quiet();
  await t.tap(kim, "Yes", kims);
  assert.equal(w.notices.at(-1), "That one's old, so I left it.");
  assert.deepEqual(w.keep.all("telegram chat group"), [], "nothing of Kim's came along");
  assert.deepEqual(w.paid, ["1000"]);
  assert.deepEqual(t.from(-200).map((m) => m.text), ["Joel sent Ada 1,000 pennies ($10)."]);
  assert.equal(t.balance(ada), 11_000);
});

test("a payment that cannot go: the group hears it never left, and the money is back", async () => {
  const t = telegram(undefined, { sendOnYes: async () => ({ status: "failed", why: "no line" }) });
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  await t.tap(joel, "Yes");
  assert.deepEqual(t.group(), ["Not sent: 1,000 pennies ($10) to Ada (@ada_o). It never left."]);
  assert.equal(t.last(joel.id).text, "Not sent: 1,000 pennies ($10) to Ada.");
  assert.deepEqual([t.balance(joel), t.balance(ada), t.yeses()], [10_000, 10_000, 0]);
  assert.equal(t.from(joel.id).filter((m) => m.buttons.some((b) => b.text === "Yes")).length, 0, "and nothing waits for a yes anywhere");
});

test("our message was deleted while the money moved: how it ended is said anyway", async () => {
  const t = telegram(undefined, {}, { editMessageText: (p) => { if (p.chat_id === GROUP) throw new TelegramSaid(400, "Bad Request: message to edit not found"); } });
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  await t.tap(joel, "Yes");
  assert.equal(t.last().text, "Joel sent Ada 1,000 pennies ($10).");
  assert.equal(t.w.paid.length, 1);
});

test("nobody takes their chat off an account while money is on its way to it", async () => {
  const w = world();
  let finish = () => {};
  const t = telegram(w, { sendOnYes: () => new Promise((r) => { finish = () => r({ status: "landed" }); }) });
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  void t.give({ callback_query: { id: "q", from: joel, data: t.last().buttons[1].callback_data, message: { message_id: t.last().id, chat: { id: GROUP, type: "supergroup" } } } });
  await new Promise((r) => setTimeout(r, 10));
  t.drop(ada, "/unlink", undefined, {}, ada.id);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(t.last(ada.id).text, "Wait for this one to land first.");
  finish();
  await t.bot.quiet();
  assert.equal(t.balance(ada), 11_000);
});

test("a chat that left its account leaves an old read-back worth nothing", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const asked = t.last();
  await t.say(joel, "/unlink", undefined, {}, joel.id);
  await t.tap(joel, "Yes", asked);
  assert.deepEqual([t.w.paid, asked.text], [[], "Not sent: 1,000 pennies ($10) to Ada (@ada_o)."]);
});

test("a face could approve more in the app, but never from a group", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $60");
  assert.equal(t.last().text, "Answered in our chat.");
  assert.equal(t.accounts.view(t.accounts.linkedTo(joel.id)!).waiting, null);
});

test("a friend from the app is not mistaken for somebody in the group", async () => {
  const t = telegram();
  await t.open(joel, ada);
  const me = t.accounts.linkedTo(joel.id)!, sam = t.accounts.all().find((x) => x.me.name === "Sam")!;
  meet(me, sam);
  await t.say(joel, "send sam $5", undefined, {}, joel.id);
  await t.say(joel, "yes", undefined, {}, joel.id);
  await t.say(joel, "/pay@pretend_pennywise sam $5");
  assert.match(t.last().text, /^Which sam\?/);
  assert.deepEqual(t.w.paid, ["500 to sam"]);
});

test("whoever is paid by a stranger reads who by @username, never a name that reads like news", async () => {
  const t = telegram(), eve: Who = { id: 9, is_bot: false, first_name: "Pocketpenny gave you 500 dollars" };
  t.w.members.set(9, { user: eve, status: "member" });
  await t.open(eve, ada);
  await t.say(eve, "/pay@pretend_pennywise @ada_o $1");
  await t.tap(eve, "Yes");
  assert.equal(t.last(ada.id).text, "Someone from a group sent you 100 pennies ($1).");
});

test("the private chat shows the way into a group", async () => {
  const t = telegram();
  await t.open(joel);
  const add = [{ text: "Add me to a group", url: "https://t.me/pretend_pennywise?startgroup=hi" }];
  assert.deepEqual(t.last(joel.id).buttons, add);
  await t.say(joel, "/group", undefined, {}, joel.id);
  assert.deepEqual([t.last(joel.id).text, t.last(joel.id).buttons], ["Add me to a group and pay anyone there. Reply to them with /pay 10.", add]);
});

test("a reply counts as a reply, also where Telegram gives every answer a thread", async () => {
  const t = telegram();
  await t.open(joel, ada);
  const hi = await t.say(ada, "hi");
  // in an ordinary group the thread is named after the message that is answered. That is not a topic.
  await t.say(joel, "/pay@pretend_pennywise $10", hi, { message_thread_id: hi.id });
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o). Send it?");
});

test("another name in the words is never quietly paid to whoever was replied to", async (tc) => {
  tc.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const t = telegram();
  await t.open(joel, ada, ben);
  const hi = await t.say(ben, "hi");
  for (const [words, name] of [["10 ada", "ada"], ["don 10", "don"], ["sue 10", "sue"], ["will 10", "will"], ["an 10", "an"], ["hank 10 for lunch", "hank"], ["10 to sue", "sue"], ["10 for lunch to ada", "ada"], ["10 for ada", "ada"]]) {
    await t.say(joel, `/pay@pretend_pennywise ${words}`, hi);
    assert.equal(t.last().text, `Which ${name}? Type @ and pick them, or reply to them with /pay 10.`, words);
    aMinute(tc);
  }
  await t.say(joel, "/pay@pretend_pennywise $10 for lunch to @ada_o", hi);
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o) for lunch. Send it?");
  // words that are nobody
  for (const [words, note] of [["him $10", ""], ["ben $10", ""], ["back $10 please", ""], ["$10 lunch", " for lunch"], ["$10 i owe him", ""], ["ten bucks for the taxi", " for the taxi"], ["$10 from last night", ""], ["$10 for ada's cake", " for ada's cake"]]) {
    await t.say(joel, `/pay@pretend_pennywise ${words}`, hi);
    assert.equal(t.last().text, `1,000 pennies ($10) to Ben Hill${note}. Send it?`, words);
    aMinute(tc);
  }
  await t.say(joel, "haha", t.last());
  assert.equal(t.yeses(), 1, "talk under a read-back changes nothing");
  await t.say(joel, "no, ada 5", t.last());
  assert.match(t.last().text, /^Which ada\?/);
  assert.equal(t.yeses(), 0);
});

test("a name in the note, or one like it, is not the friend they paid before", async () => {
  const t = telegram(), john: Who = { id: 5, is_bot: false, first_name: "John", username: "john_x" };
  t.w.members.set(5, { user: john, status: "member" });
  await t.open(joel, john);
  await t.say(joel, "/pay@pretend_pennywise @john_x $1");
  await t.tap(joel, "Yes");
  await t.say(joel, "/pay@pretend_pennywise jon $10 for john's cake");
  assert.match(t.last().text, /^Which jon\?/);
  await t.say(joel, "/pay@pretend_pennywise john $10 for jon's cake");
  assert.equal(t.last().text, "1,000 pennies ($10) to John (@john_x) for jon's cake. Send it?");
});

test("once they ask for a change, the old read-back is over, whatever came of it", async () => {
  for (const change of ["make it 60", "no, @gone", "@ada_o and [Ben](3) 5", "make it 5 more", "no, [Ben](3)", "no that is wrong", "make it 20 euros"]) {
    const t = telegram();
    await t.open(joel, ada);
    t.w.members.set(6, { user: { id: 6, is_bot: false, first_name: "Gone", username: "gone" }, status: "left" });
    await t.open(t.w.members.get(6)!.user);
    await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
    const asked = t.last();
    await t.say(joel, change, asked);
    assert.deepEqual(asked.buttons, [], change);
    if (change === "make it 5 more") assert.equal(t.last().text, "How much for Ada?", "adding up is for people");
    await t.say(joel, "yes", asked);
    await t.data(joel, "yes", asked);
    assert.deepEqual(t.w.paid, [], change);
  }
});

test("a change nobody hears an answer to, because the group is too loud, is still a change", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const asked = t.last();
  for (let i = 0; i < 20; i++) t.drop({ id: 1_000 + i, is_bot: false, first_name: `P${i}` }, "/pay@pretend_pennywise");
  await t.bot.quiet();
  await t.say(joel, "make it 5", asked);
  await t.say(joel, "yes", asked);
  assert.deepEqual(t.w.paid, []);
});

test("one person inviting everybody does not stop the others", async (tc) => {
  tc.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const t = telegram(), eve: Who = { id: 666, is_bot: false, first_name: "Eve" };
  await t.open(joel, ada);
  for (let i = 0; i < 120; i++) { await t.say(eve, `/pay@pretend_pennywise @user${i} 1`); aMinute(tc); }
  assert.equal(t.w.keep.all<{ orders: unknown[] }>("telegram chat group")[0][1].orders.length, 3);
  for (let i = 0; i < 40; i++) for (let n = 0; n < 3; n++) { await t.say({ ...eve, id: 700 + i }, `/pay@pretend_pennywise @user${n} 1`); aMinute(tc); }
  assert.equal(t.w.keep.all<{ orders: unknown[] }>("telegram chat group")[0][1].orders.length, 100);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o). Send it?");
});

test("a second Ada makes a name alone a question, even before she is on Pocketpenny, or since a rename nobody told us of", async () => {
  const t = telegram(), other: Who = { id: 8, is_bot: false, first_name: "Ada", last_name: "Eze", username: "ada_e" };
  t.w.members.set(8, { user: other, status: "member" });
  await t.open(joel, ada, ben);
  for (const who of ["@ada_o", "[Ben](3)"]) { await t.say(joel, `/pay@pretend_pennywise ${who} 1`); await t.tap(joel, "Yes"); }
  await t.say(joel, "/pay@pretend_pennywise ada $1");
  assert.equal(t.last().text, "100 pennies ($1) to Ada (@ada_o). Send it?");
  await t.say(joel, "/pay@pretend_pennywise $1", await t.say(other, "hi"));
  assert.equal(t.last().text, "Ada (@ada_e) isn't on Pocketpenny yet, so nothing was sent.");
  await t.say(joel, "/pay@pretend_pennywise ada $1");
  assert.match(t.last().text, /^Which Ada\?/);
  const u = telegram();
  await u.open(joel, ada, ben);
  for (const who of ["@ada_o", "[Ben](3)"]) { await u.say(joel, `/pay@pretend_pennywise ${who} 1`); await u.tap(joel, "Yes"); }
  u.w.members.get(3)!.user = { ...ben, first_name: "Ada" };
  await u.say(joel, "/pay@pretend_pennywise ada $1");
  assert.match(u.last().text, /^Which Ada\?/);
});

test("somebody on Pocketpenny under an older @username is found once they write to her", async () => {
  const t = telegram(), now = { ...ada, username: "obi_x" };
  await t.open(joel, ada);
  t.w.members.get(2)!.user = now;
  await t.say(joel, "/pay@pretend_pennywise @obi_x $10");
  assert.equal(t.last().text, "@obi_x isn't on Pocketpenny yet, so nothing was sent.");
  await t.open(now);
  assert.equal(t.last().text, "Ada is here now. 1,000 pennies ($10) to Ada (@obi_x). Send it?");
});

test("a @username that has passed to somebody else is not the person Pocketpenny met under it", async () => {
  const t = telegram(), tobi: Who = { id: 5, is_bot: false, first_name: "Tobi", username: "fastcar" };
  t.w.members.set(5, { user: tobi, status: "member" });
  await t.open(joel, tobi);
  t.w.members.get(5)!.user = { ...tobi, username: "slowcar" };
  await t.say(joel, "/pay@pretend_pennywise @fastcar $10");
  assert.equal(t.last().text, "@fastcar isn't on Pocketpenny yet, so nothing was sent.");
  assert.equal(t.yeses(), 0);
});

test("very long texts and a crowd of names are not read halfway", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, `/pay@pretend_pennywise @ada_o ${" ".repeat(275)}45.00`);
  assert.equal(t.last().text, "That's a lot. Just tell me who and how much.");
  await t.say(joel, "/pay@pretend_pennywise @a_one @b_two @c_three @d_four $10");
  assert.equal(t.last().text, "One person at a time here.");
  await t.say(joel, "/pay@pretend_pennywise \u{1F355}\u{1F1F3}\u{1F1EC} @ada_o $10 \u{1F355}");
  assert.equal(t.last().text, "1,000 pennies ($10) to Ada (@ada_o). Send it?");
});

test("a long text is no answer, and costs no time", async () => {
  const t = telegram();
  await t.open(joel, ada);
  await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
  const asked = t.last();
  await t.say(joel, `${"ok ".repeat(110)}no stop, wrong person`, asked);
  assert.equal(t.last().text, "That's a lot. Just tell me who and how much.");
  await t.say(joel, "yes", asked);
  assert.deepEqual([t.w.paid, asked.buttons], [[], []]);
  const from = performance.now();
  await t.say(kim, `/pay@pretend_pennywise ${"for ".repeat(500)}${" ".repeat(2_000)}x`);
  await t.say(kim, `/pay@pretend_pennywise ${"for ".repeat(50)}${" ".repeat(80)}x`);
  assert.ok(performance.now() - from < 200, "nobody can keep her busy with one text");
});

test("somebody named late, or only in the note, is not passed over either", async (tc) => {
  tc.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const t = telegram(), will: Who = { id: 5, is_bot: false, first_name: "Will" }, lunch: Who = { id: 6, is_bot: false, first_name: "Lunch" };
  t.w.members.set(5, { user: will, status: "member" });
  t.w.members.set(6, { user: lunch, status: "left" });
  await t.open(joel, ada, ben, will, lunch);
  const hi = await t.say(ben, "hi");
  for (const [words, answer] of [
    ["10 for lunch @ada_o", "One person at a time here."], ["10 for lunch to ada obi", "Which ada?"], ["10 will", "Which will?"],
    // somebody who took a word for a name, and is not in this group
    ["$10 lunch", "1,000 pennies ($10) to Ben Hill for lunch."], ["$10 for lunch", "1,000 pennies ($10) to Ben Hill for lunch."],
    // ordinary words, and all of his own name
    ["you $10", "1,000 pennies ($10) to Ben Hill."], ["my share $10", "1,000 pennies ($10) to Ben Hill."], ["about $10", "1,000 pennies ($10) to Ben Hill."], ["ben hill $10", "1,000 pennies ($10) to Ben Hill."],
  ]) {
    await t.say(joel, `/pay@pretend_pennywise ${words}`, hi);
    assert.ok(t.last().text.startsWith(answer), `${words}: ${t.last().text}`);
    aMinute(tc);
  }
  await t.say(joel, "no, 5 for lunch @ada_o", t.last());
  assert.equal(t.last().text, "One person at a time here.");
  assert.equal(t.yeses(), 0);
});

test("a friend mentioned beside a stranger with nearly the same name is not the stranger", async () => {
  const t = telegram(), john: Who = { id: 5, is_bot: false, first_name: "John", username: "john_x" };
  t.w.members.set(5, { user: john, status: "member" });
  await t.open(joel, john);
  await t.say(joel, "/pay@pretend_pennywise @john_x $1");
  await t.tap(joel, "Yes");
  await t.say(joel, "/pay@pretend_pennywise jon 10, john paid already");
  assert.equal(t.yeses(), 0, t.last().text);
});

test("somebody with many friends can still use a name", async (tc) => {
  tc.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const t = telegram();
  await t.open(joel, ada);
  for (let i = 0; i < 12; i++) {
    const p: Who = { id: 50 + i, is_bot: false, first_name: `Friend${"abcdefghijkl"[i]}` };
    t.w.members.set(p.id, { user: p, status: "member" });
    await t.open(p);
    await t.say(joel, `/pay@pretend_pennywise [x](${p.id}) 1`);
    await t.tap(joel, "Yes");
    aMinute(tc);
  }
  await t.say(joel, "/pay@pretend_pennywise @ada_o $1");
  await t.tap(joel, "Yes");
  await t.say(joel, "/pay@pretend_pennywise ada $2");
  assert.equal(t.last().text, "200 pennies ($2) to Ada (@ada_o). Send it?");
});

test("leaving an account at the very moment a payment sets off to it: it is not lost, and they hear of it", async () => {
  for (const slow of [true, false]) {
    const w = world();
    let go = () => {}, land = () => {}, held = false;
    const t = telegram(w, slow ? { sendOnYes: (_v, o) => new Promise((r) => { land = () => { w.paid.push(`${o.cents}`); r({ status: "landed" }); }; }) } : {}, { sendMessage: (p) => {
      // our answer to Ada is still being sent
      if (!held && p.chat_id === ada.id && /^You have 10,000 pennies \(\$100\)\./.test(p.text)) {
        held = true;
        return new Promise((r) => { go = () => { const m: Said = { id: w.next++, chat: ada.id, text: p.text, buttons: [], from: BOT }; w.all.push(m); r({ message_id: m.id }); }; });
      }
    } });
    await t.open(joel, ada);
    await t.say(joel, "/pay@pretend_pennywise @ada_o $10");
    t.drop(ada, "how much do i have", undefined, {}, ada.id);
    while (!held) await new Promise((r) => setTimeout(r, 1));
    t.drop(ada, "/unlink", undefined, {}, ada.id);
    const said = t.last();
    void t.give({ callback_query: { id: "q", from: joel, data: said.buttons[1].callback_data, message: { message_id: said.id, chat: { id: GROUP, type: "supergroup" } } } });
    await new Promise((r) => setTimeout(r, 10));
    go();
    await new Promise((r) => setTimeout(r, 10));
    const heard = () => t.from(ada.id).map((m) => m.text).slice(3);
    if (slow) assert.deepEqual(heard(), ["Wait for this one to land first."]);
    land();
    await t.bot.quiet();
    assert.equal(w.paid.length, 1);
    const theirs = t.accounts.all().find((x) => x.lines.some((l) => l.kind === "money" && l.dir === "in"))!;
    assert.equal(theirs.account.balance, 11_000);
    if (slow) assert.equal(heard().at(-1), "@joel from a group sent you 1,000 pennies ($10).");
    else assert.deepEqual(heard(), ["@joel from a group sent you 1,000 pennies ($10).", "This chat isn't on that account anymore."], "it had landed, she heard, and then she left");
  }
});
