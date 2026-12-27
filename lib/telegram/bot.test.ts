import assert from "node:assert/strict";
import { test } from "node:test";
import type { Member, Money } from "../accounts/accounts.ts";
import { inMemory, type Keep } from "../keep.ts";
import type { Result } from "../pay/send.ts";
import { lands, meet, pretend, RECEIPT, tick, types } from "../pretend.ts";
import { TelegramSaid, type Api } from "./api.ts";
import { createBot, type Message } from "./bot.ts";

type Said = { id: number; text: string; buttons: { text: string; url?: string }[] };

/** Telegram, pretended: message numbers count up in a chat, whoever writes. */
type Phone = { said: Said[]; next: number };
function telegram(over: Partial<Money> = {}, api_: Partial<Record<string, () => unknown>> = {}, keep: Keep = inMemory(), phone: Phone = { said: [], next: 1 }, app?: string) {
  const { said } = phone;
  let update = 1;
  const flat = (p: { reply_markup?: { inline_keyboard: Said["buttons"][] } }) => p.reply_markup?.inline_keyboard.flat() ?? [];
  const api = (async (method: string, p: never) => {
    if (api_[method]) return api_[method]!();
    const q = p as { message_id: number; text: string };
    if (method === "sendMessage") { said.push({ id: phone.next, text: q.text, buttons: flat(p) }); return { message_id: phone.next++ }; }
    const m = said.find((x) => x.id === q.message_id);
    if (method === "editMessageText") Object.assign(m!, { text: q.text, buttons: flat(p) });
    if (method === "editMessageReplyMarkup") m!.buttons = flat(p);
    return true;
  }) as Api;
  const p = pretend(over, keep), bot = createBot(p.accounts, api, keep, { app });
  const me = { id: 7, is_bot: false, first_name: "Ada" }, chat = { id: 7, type: "private" };
  const message = (text: string | undefined, more: Partial<Message> = {}): Message => ({ message_id: phone.next++, date: Date.now() / 1_000, chat, from: me, text, ...more });
  return {
    ...p, bot, phone, said, me, chat,
    /** without waiting for an answer */
    drop: (text: string | undefined, more?: Partial<Message>) => bot.receive({ update_id: update++, message: message(text, more) }),
    async text(text: string | undefined, more?: Partial<Message>) { this.drop(text, more); await bot.quiet(); },
    async edit(text: string) { bot.receive({ update_id: update++, edited_message: message(text) }); await bot.quiet(); },
    async tap(data: string, id: number, from = me, where = chat) { bot.receive({ update_id: update++, callback_query: { id: "q", from, data, message: { message_id: id, chat: where } } }); await bot.quiet(); },
    /** Texts a code, and says the account is theirs. */
    async join(s: Member) { await this.text(p.accounts.linkCode(s).code); await this.tap("mine", said.at(-1)!.id); },
    last: () => said.at(-1)!,
    texts: () => said.map((m) => m.text),
    withYes: () => said.filter((m) => m.buttons.some((b) => b.text === "Yes")),
  };
}
/** The same, with this chat on Ada's account already. */
function linked(...how: Parameters<typeof telegram>) {
  const t = telegram(...how);
  t.accounts.link(t.accounts.linkCode(t.ada).code, 7, "Ada");
  return t;
}
/** It never says how a payment ended. */
const stuck: Partial<Money> = { sendOnYes: (_from, _o, tell) => { tell.leaving(); return new Promise(() => {}); } };

test("hello, a read-back, a tap, and a receipt", async () => {
  const t = linked();
  await t.text("/start");
  assert.equal(t.last().text, "Tell me who and how much. Like: send maya 20 pennies, or $20 for dinner.");
  await t.text("send maya $20 for dinner");
  assert.equal(t.last().text, "2,000 pennies ($20) to Maya for dinner. Send it?");
  await t.tap("yes", t.last().id);
  assert.deepEqual(t.paid, ["maya 2000"]);
  const line = t.said.at(-2)!;
  assert.equal(line.text, "You sent Maya 2,000 pennies ($20) for dinner.");
  assert.deepEqual(line.buttons, [{ text: "Receipt", url: RECEIPT }]);
  assert.equal(t.last().text, "Sent. Maya has it.");
  assert.equal(t.withYes().length, 0);
});

test("a chat has no account of its own: it says where to get one, whatever is said", async () => {
  const t = telegram({}, {}, undefined, undefined, "https://pennywise.test/app");
  for (const words of ["/start", "hi", "send maya $20", "yes", "/unlink", "/start group"]) {
    await t.text(words);
    assert.match(t.last().text, /^I don't know you yet\. Ask a friend/, words);
    assert.deepEqual(t.last().buttons, [{ text: "Open Pocketpenny", url: "https://pennywise.test/app" }]);
  }
  assert.deepEqual([t.accounts.all().length, t.paid], [4, []]);
});

test("a change moves the buttons, and the old Yes sends nothing", async () => {
  const t = linked();
  await t.text("send maya $20");
  const old = t.last().id;
  await t.text("actually make it 10");
  assert.deepEqual(t.withYes().map((m) => m.text), ["1,000 pennies ($10) to Maya. Send it?"]);
  await t.tap("yes", old);
  assert.deepEqual(t.paid, []);
  assert.match(t.texts().join("\n"), /That one's old, so I left it\./);
  assert.equal(t.withYes().length, 1);
  await t.text("yh");
  assert.deepEqual(t.paid, ["maya 1000"]);
});

test("a yes typed before the read-back arrived does not count", async () => {
  const t = linked();
  t.drop("send maya $20");
  t.drop("yes");
  await t.bot.quiet();
  assert.deepEqual(t.paid, []);
  assert.equal(t.last().text, "Still waiting: 2,000 pennies ($20) to Maya. Send it?");
  assert.equal(t.withYes().length, 1);
  await t.text("yes");
  assert.deepEqual(t.paid, ["maya 2000"]);
  // typed before it was on the screen, but getting here after it
  await t.text("send dad $5");
  await t.text("yes", { message_id: t.last().id - 0.5 });
  assert.deepEqual([t.paid.length, t.last().text], [1, "Still waiting: 500 pennies ($5) to Dad. Send it?"]);
});

test("a double tap pays once", async () => {
  const t = linked();
  await t.text("send dad $5");
  const { id } = t.last();
  await Promise.all([t.tap("yes", id), t.tap("yes", id)]);
  await t.tap("yes", id);
  assert.deepEqual(t.paid, ["dad 500"]);
});

test("forwards, inline bots, edits, pictures and old texts never approve", async () => {
  const t = linked();
  await t.text("send dad $5");
  await t.text("yes", { forward_origin: { type: "user" } });
  await t.text("yes", { via_bot: { id: 9 } });
  await t.edit("yes");
  await t.text(undefined);
  await t.text("yes", { date: Date.now() / 1_000 - 3_600 });
  await t.text("yes ".repeat(200));
  assert.deepEqual(t.paid, []);
  assert.equal(t.texts().filter((x) => x.startsWith("I don't act on forwarded texts.")).length, 2);
  assert.ok(t.texts().includes("I was away for a bit. Say that again?"));
  assert.equal(t.withYes().length, 1);
});

test("a tap Telegram calls too old does not count", async () => {
  const t = linked({}, { answerCallbackQuery: () => { throw new TelegramSaid(400, "query is too old"); } });
  await t.text("send dad $5");
  await t.tap("yes", t.last().id);
  assert.deepEqual(t.paid, []);
  assert.equal(t.last().text, "I was away for a bit. Say that again?");
});

test("groups, bots and somebody else's tap are ignored", async () => {
  const t = linked();
  await t.text("send dad $5");
  const { id } = t.last(), before = t.said.length;
  await t.text("yes", { chat: { id: -100, type: "supergroup" } });
  await t.text("yes", { from: { id: 7, is_bot: true } });
  await t.tap("yes", id, { id: 8, is_bot: false, first_name: "Eve" });
  assert.deepEqual([t.paid.length, t.said.length], [0, before]);
});

test("over the limit points to the app for a face, and a yes here is not one", async () => {
  for (const app of [undefined, "https://pennywise.test/app"]) {
    const t = linked({}, {}, undefined, undefined, app);
    await t.text("send dad $60");
    assert.equal(t.last().text, `6,000 pennies ($60) to Dad. That's over your $50 a day. Use Face ID, or make it 5,000 pennies ($50) or less.${app ? "" : " Face ID is in the app."}`);
    assert.deepEqual(t.last().buttons, app ? [{ text: "Use Face ID", url: app }] : []);
    const { id } = t.last();
    await t.text("yes");
    await t.tap("yes", id);
    assert.deepEqual([t.paid, t.accounts.view(t.ada).waiting!.needs], [[], "face"]);
  }
});

test("two people never share money or a payment", async () => {
  const t = linked(), other = { chat: { id: 8, type: "private" }, from: { id: 8, is_bot: false, first_name: "Dad" } };
  t.accounts.link(t.accounts.linkCode(t.dad).code, 8, "Dad");
  await t.text("send sam $5");
  await t.text("yes", other);
  assert.deepEqual(t.paid, []);
  await t.text("how much do i have left", other);
  assert.equal(t.last().text, "You have 0 pennies.");
});

test("a friend's money lands in their own chat, and nothing said there can send the sender's", async () => {
  const t = linked(), maya = { chat: { id: 9, type: "private" }, from: { id: 9, is_bot: false, first_name: "Maya" } };
  t.accounts.link(t.accounts.linkCode(t.maya).code, 9, "Maya");
  await t.text("send maya $20 for dinner");
  const { id } = t.last();
  await t.text("yes", maya);
  await t.tap("yes", id, maya.from, maya.chat);
  assert.deepEqual(t.paid, []);
  await t.text("yes");
  await lands(t.accounts, t.maya);
  await t.bot.quiet();
  // no receipt: it leads to the sender's account
  assert.deepEqual(t.said.filter((m) => m.text === "Ada sent you 2,000 pennies ($20) for dinner.").map((m) => m.buttons), [[]]);
  await t.text("who paid me", maya);
  assert.equal(t.last().text, "Ada sent you 2,000 pennies ($20) for dinner just now.");
});

test("one person cannot wear it out", async () => {
  const t = linked();
  for (let i = 0; i < 60; i++) t.drop("send dad $5");
  await t.bot.quiet();
  assert.equal(t.texts().filter((x) => x === "Slow down a little. Try me again in a minute.").length, 1);
  assert.ok(t.said.length < 40, `${t.said.length}`);
});

test("after a restart an old button says so", async () => {
  const t = linked();
  await t.tap("yes", 99);
  assert.deepEqual([t.last().text, t.paid.length], ["That one's old, so I left it.", 0]);
});

test("the network being slow is said plainly, and never as sent", async () => {
  const t = linked({ sendOnYes: async (_from, _o, tell) => { tell.leaving(); tell.slow(); return { status: "failed", why: "no line" }; } });
  await t.text("send dad $5");
  await t.text("yes");
  const all = t.texts();
  assert.ok(all.includes("The network is slow. I don't know yet if Dad has it. I'll text you when I do."));
  assert.ok(all.includes("Not sent: 500 pennies ($5) to Dad."));
  assert.ok(!all.some((x) => /^Sent|You sent/.test(x)));
});

// ---------- the server stops and starts again ----------

test("after a restart the same chat goes on, and the button from before still belongs to its payment", async () => {
  const t = linked();
  await t.text("send dad $5");
  const old = t.last().id;
  await t.text("make it 7");
  const now = t.last().id, count = t.said.length;
  const back = telegram({}, {}, t.keep, t.phone);
  await back.bot.quiet();
  assert.equal(back.said.length, count, "nothing is said twice");
  await back.tap("yes", old);
  assert.deepEqual(back.paid, []);
  await back.tap("yes", now);
  assert.deepEqual(back.paid, ["dad 700"]);
  assert.equal(back.last().text, "Sent. Dad has it.");
});

test("stopped while a payment was moving: its line is finished and the end is told once", async () => {
  const t = linked(stuck);
  await t.text("send dad $5");
  t.drop("yes");
  while (!t.texts().includes("Sending: 500 pennies ($5) to Dad.")) await tick();
  await tick(5);
  const back = telegram({ begun: () => true, carryOn: async () => ({ status: "landed", receipt: RECEIPT }) }, {}, t.keep, t.phone);
  await back.bot.quiet();
  assert.deepEqual(back.texts().slice(-2), ["You sent Dad 500 pennies ($5).", "Sent. Dad has it."]);
  assert.equal(back.texts().filter((x) => /Dad has it/.test(x)).length, 1);
});

test("a line Telegram never answered for is sent later, and one it refuses is let go", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(setImmediate); };
  let trouble: number | undefined, sent = 0;
  const deaf = linked({}, { sendMessage: () => { if (trouble != null) throw new TelegramSaid(trouble, "no"); return { message_id: 100 + ++sent }; } });
  trouble = 0;
  deaf.drop("hi");
  await settle();
  assert.equal(sent, 0);
  trouble = undefined;
  t.mock.timers.tick(20_000);
  await settle();
  assert.equal(sent, 1);
  trouble = 403;
  deaf.drop("hi");
  await settle();
  trouble = undefined;
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(sent, 1);
});

// ---------- the same account as the app ----------

test("one balance, one history, and money shows up in both", async () => {
  const t = telegram(), { accounts, ada } = t;
  await types(accounts, ada, "send dad $5");
  await types(accounts, ada, "yes");
  await lands(accounts, ada);
  await t.text("/start");
  await t.text(`/start ${accounts.linkCode(ada).code.replace("-", "")}`);
  await t.tap("mine", t.last().id);
  assert.equal(t.last().text, "Linked. You have 9,500 pennies ($95), the same money as in the app. 100 pennies make a dollar.");
  await t.text("who did i pay");
  assert.equal(t.last().text, "500 pennies ($5) to Dad.");
  // words said in the app stay there. The money does not.
  await types(accounts, ada, "send sam $10 for lunch");
  await t.bot.quiet();
  assert.equal(t.last().text, "500 pennies ($5) to Dad.");
  // so a yes from here cannot be for something they have not seen here
  await t.text("yes");
  assert.deepEqual([t.paid.length, t.last().text], [1, "Still waiting: 1,000 pennies ($10) to Sam for lunch. Send it?"]);
  await types(accounts, ada, "yes");
  await t.bot.quiet();
  assert.equal(t.last().text, "You sent Sam 1,000 pennies ($10) for lunch.");
  assert.equal(t.withYes().length, 0);
  // and the app shows what was said here
  await t.text("send maya $20");
  await t.tap("yes", t.last().id);
  assert.deepEqual([t.paid, accounts.view(ada).balance], [["dad 500", "sam 1000", "maya 2000"], 6_500]);
  const said = ada.lines.flatMap((l) => (l.kind === "text" ? [`${l.from}: ${l.text}`] : []));
  assert.ok(said.includes("me: send maya $20"));
  assert.equal(said.at(-1), "pennywise: Sent. Maya has it.");
});

test("a code names the account it is for, and moves nothing until they say it is theirs", async () => {
  const t = telegram(), { accounts, dad } = t, { code } = accounts.linkCode(dad);
  // somebody sent them a link that opens this chat with a code in it
  await t.text(`/start ${code.replace("-", "")}`);
  const asked = t.last();
  assert.equal(asked.text, "This puts an account called Dad in this chat. Money for you here goes there, and that app shows what you text. If somebody sent you this, say no: anybody can use your name. Is it yours?");
  assert.deepEqual([asked.buttons.map((b) => b.text), accounts.linkedTo(7)], [["Not now", "It's mine"], undefined]);
  for (const word of ["yes", "ok", "no"]) {
    await t.text(word);
    assert.deepEqual([t.last().text, accounts.linkedTo(7)], ["Tap a button for that one.", undefined]);
  }
  await t.tap("not mine", asked.id);
  assert.deepEqual([t.last().text, asked.buttons], ["Okay, nothing changed.", []]);
  await t.tap("mine", asked.id);
  assert.equal(accounts.linkedTo(7), undefined);
});

test("a chat that is on an account cannot be talked onto another one", async () => {
  const t = linked(), { accounts, ada, sam } = t, { code } = accounts.linkCode(sam);
  await t.text(`/start ${code.replace("-", "")}`);
  assert.deepEqual([t.last().text, t.last().buttons], ["This chat is on an account already. To change that, text /unlink first, then send the code again.", []]);
  await t.tap("mine", t.last().id);
  assert.equal(accounts.linkedTo(7), ada);
  await t.text(accounts.linkCode(ada).code);
  assert.equal(t.last().text, "This chat is on that account already.");
  // they do want to: out first, and the code is still good
  await t.text("/unlink");
  assert.equal(t.last().text, "This chat isn't on that account anymore.");
  await t.join(sam);
  assert.deepEqual([accounts.linkedTo(7), accounts.view(ada).linked], [sam, undefined]);

  // two questions open at once, and both are answered with "it's mine"
  const u = telegram();
  await u.text(u.accounts.linkCode(u.sam).code);
  const first = u.last().id;
  await u.text(u.accounts.linkCode(u.ada).code);
  await u.tap("mine", u.last().id);
  await u.tap("mine", first);
  assert.equal(u.accounts.linkedTo(7), u.ada);
});

test("guessing codes stops after five, also after a restart, and a forwarded code is not theirs to use", async () => {
  const t = telegram(), { code } = t.accounts.linkCode(t.ada);
  await t.text(code, { forward_origin: {} });
  assert.equal(t.accounts.linkedTo(7), undefined);
  for (let i = 0; i < 5; i++) await t.text("K7QM-4XPD");
  assert.equal(t.last().text, "That code doesn't work. It lasts ten minutes and works once. Get a new one in the app.");
  for (const now of [t, telegram({}, {}, t.keep, t.phone)]) {
    await now.text(code);
    assert.deepEqual([now.last().text, now.accounts.linkedTo(7)], ["That's too many tries. Give it an hour.", undefined]);
  }
});

test("leaving waits for money on its way, and leaves nothing behind that could be approved", async () => {
  let land = (_: Result) => {};
  const t = linked({ sendOnYes: () => new Promise((r) => { land = r; }) });
  await t.text("send dad $5");
  t.drop("yes");
  await tick(5);
  t.drop("/unlink");
  await tick(5);
  assert.equal(t.last().text, "Wait for this one to land first.");
  assert.ok(t.texts().includes("Sending: 500 pennies ($5) to Dad."));
  land({ status: "landed", receipt: RECEIPT });
  await t.bot.quiet();
  await t.text("send sam $7");
  const waiting = t.last();
  const count = t.said.length;
  await t.text("/unlink");
  assert.deepEqual([t.texts().slice(count), waiting.buttons, t.accounts.view(t.ada).linked], [["This chat isn't on that account anymore."], [], undefined]);
  await t.tap("yes", waiting.id);
  await t.text("yes");
  // nor when they are back: it has to be read back here again first
  await t.join(t.ada);
  await t.text("yes");
  assert.equal(t.last().text, "Still waiting: 700 pennies ($7) to Sam. Send it?");
  assert.deepEqual([t.accounts.linkedTo(7), t.ada.account.sent.length], [t.ada, 1]);
});

test("the app takes the account away: the chat hears it, and its buttons are worth nothing", async () => {
  const t = linked();
  await t.text("send dad $5");
  const { id } = t.last();
  t.accounts.cutOff(t.ada);
  await tick();
  await t.bot.quiet();
  assert.equal(t.last().text, "This chat isn't on that account anymore.");
  await t.tap("yes", id);
  assert.deepEqual([t.paid, t.withYes()], [[], []]);
});

test("a code that ran out while they thought about it links nothing, and the question survives a restart", async (t) => {
  const p = telegram();
  await p.text(p.accounts.linkCode(p.ada).code);
  const asked = p.last().id, now = Date.now(), back = telegram({}, {}, p.keep, p.phone);
  t.mock.method(Date, "now", () => now + 11 * 60_000);
  await back.tap("mine", asked);
  assert.match(back.last().text, /^That code doesn't work\./);
  assert.equal(back.accounts.linkedTo(7), undefined);
  t.mock.restoreAll();

  const q = telegram();
  await q.text(q.accounts.linkCode(q.maya).code);
  const again = telegram({}, {}, q.keep, q.phone);
  await again.tap("mine", again.last().id);
  assert.equal(again.accounts.linkedTo(7), again.maya);
});

test("a friend is paid by the name they were given here, and hears the name they gave", async () => {
  const t = linked(), zoe = t.enroll("Zoe", "USD", 9_000);
  meet(t.ada, zoe);
  t.ada.me.friends.at(-1)!.name = "Zee";
  zoe.me.friends.at(-1)!.name = "Ades";
  await t.text("send zee $5 for coffee");
  assert.equal(t.last().text, "500 pennies ($5) to Zee for coffee. Send it?");
  await t.text("yes");
  await lands(t.accounts, t.ada, zoe);
  assert.deepEqual([t.paid, zoe.account.balance, zoe.account.got[0].from], [["zoe 500"], 9_500, "Ades"]);
});
