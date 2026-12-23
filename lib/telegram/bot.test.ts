import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemo, type Money } from "../demo/demo.ts";
import type { Result } from "../pay/send.ts";
import { TelegramSaid, type Api } from "./api.ts";
import { createBot, type Message } from "./bot.ts";

type Said = { id: number; text: string; buttons: { text: string; url?: string }[] };

/** Telegram, pretended: message numbers count up in a chat, whoever writes. */
function pretend(over: Partial<Money> = {}, api_: Partial<Record<string, () => unknown>> = {}) {
  const paid: string[] = [], said: Said[] = [], calls: string[] = [];
  let next = 1, update = 1;
  const flat = (p: { reply_markup?: { inline_keyboard: Said["buttons"][] } }) => p.reply_markup?.inline_keyboard.flat() ?? [];
  const api = (async (method: string, p: never) => {
    calls.push(method);
    if (api_[method]) return api_[method]!();
    const q = p as { message_id: number; text: string };
    if (method === "sendMessage") { said.push({ id: next, text: q.text, buttons: flat(p) }); return { message_id: next++ }; }
    const m = said.find((x) => x.id === q.message_id);
    if (method === "editMessageText") Object.assign(m!, { text: q.text, buttons: flat(p) });
    if (method === "editMessageReplyMarkup") m!.buttons = flat(p);
    return true;
  }) as Api;
  const money: Money = {
    warmUp() {}, roomForOneMore: () => true,
    market: async () => ({ rateMicros: 934_632, euroRoom: 2_300, fresh: true }),
    takeAccount: async () => ({ account: "C", owner: {} as never }),
    sendOnYes: async (_v, o): Promise<Result> => { paid.push(`${o.person.id} ${o.cents}`); return { status: "landed", receipt: "https://example.test/tx/1", ...(o.eurCents != null ? { eurCents: 1_869 } : {}) }; },
    challengeFor: async () => { throw new Error("no faces here"); }, learnFace: async () => {}, passkeyFrom: () => { throw new Error("no faces here"); },
    ...over,
  };
  const bot = createBot(createDemo(money), api);
  const me = { id: 7, is_bot: false, first_name: "Ada" }, chat = { id: 7, type: "private" };
  const message = (text: string | undefined, more: Partial<Message> = {}): Message => ({ message_id: next++, date: Date.now() / 1_000, chat, from: me, text, ...more });
  return {
    bot, paid, said, calls, me, chat, message,
    /** without waiting for Penny */
    drop: (text: string | undefined, more?: Partial<Message>) => bot.receive({ update_id: update++, message: message(text, more) }),
    async text(text: string | undefined, more?: Partial<Message>) { this.drop(text, more); await bot.quiet(); },
    async edit(text: string) { bot.receive({ update_id: update++, edited_message: message(text) }); await bot.quiet(); },
    async tap(data: string, id: number, from = me, where = chat) { bot.receive({ update_id: update++, callback_query: { id: "q", from, data, message: { message_id: id, chat: where } } }); await bot.quiet(); },
    last: () => said.at(-1)!,
    withYes: () => said.filter((m) => m.buttons.some((b) => b.text === "Yes")),
  };
}

test("hello, a read-back, a tap, and a receipt", async () => {
  const t = pretend();
  await t.text("/start");
  assert.equal(t.last().text, "Hi Ada. You have $100 of test money. You can pay Maya, Dad, Sam, Mei, Ravi and Ana. Like: send maya 20 for dinner.");
  await t.text("send maya 20 for dinner");
  assert.equal(t.last().text, "$20 to Maya for dinner. She gets €18.69. Send it?");
  await t.tap("yes", t.last().id);
  assert.deepEqual(t.paid, ["maya 2000"]);
  const line = t.said.at(-2)!;
  assert.equal(line.text, "You sent Maya $20 for dinner. Maya got €18.69.");
  assert.deepEqual(line.buttons, [{ text: "Receipt", url: "https://example.test/tx/1" }]);
  assert.equal(t.last().text, "Sent. Maya has it.");
  assert.equal(t.withYes().length, 0);
});

test("a change moves the buttons, and the old Yes sends nothing", async () => {
  const t = pretend();
  await t.text("send maya 20");
  const old = t.last().id;
  await t.text("actually make it 10");
  assert.deepEqual(t.withYes().map((m) => m.text), ["$10 to Maya. She gets €9.34. Send it?"]);
  await t.tap("yes", old);
  assert.deepEqual(t.paid, []);
  assert.match(t.said.map((m) => m.text).join("\n"), /That one's old, so I left it\./);
  assert.equal(t.withYes().length, 1);
  await t.text("yh");
  assert.deepEqual(t.paid, ["maya 1000"]);
});

test("a yes typed before the read-back arrived does not count", async () => {
  const t = pretend();
  t.drop("send maya 20");
  t.drop("yes");
  await t.bot.quiet();
  assert.deepEqual(t.paid, []);
  assert.equal(t.last().text, "Still waiting: $20 to Maya. She gets €18.69. Send it?");
  assert.equal(t.withYes().length, 1);
  await t.text("yes");
  assert.deepEqual(t.paid, ["maya 2000"]);
});

test("a double tap pays once", async () => {
  const t = pretend();
  await t.text("send dad 5");
  const { id } = t.last();
  await Promise.all([t.tap("yes", id), t.tap("yes", id)]);
  await t.tap("yes", id);
  assert.deepEqual(t.paid, ["dad 500"]);
});

test("forwards, inline bots, edits, pictures and old texts never approve", async () => {
  const t = pretend();
  await t.text("send dad 5");
  await t.text("yes", { forward_origin: { type: "user" } });
  await t.text("yes", { via_bot: { id: 9 } });
  await t.edit("yes");
  await t.text(undefined);
  await t.text("yes", { date: Date.now() / 1_000 - 3_600 });
  await t.text("yes ".repeat(200));
  assert.deepEqual(t.paid, []);
  assert.equal(t.said.filter((m) => m.text.startsWith("I don't act on forwarded texts.")).length, 2);
  assert.ok(t.said.some((m) => m.text === "I was away for a bit. Say that again?"));
  assert.equal(t.withYes().length, 1);
});

test("a tap Telegram calls too old does not count", async () => {
  const t = pretend({}, { answerCallbackQuery: () => { throw new TelegramSaid(400, "query is too old"); } });
  await t.text("send dad 5");
  await t.tap("yes", t.last().id);
  assert.deepEqual(t.paid, []);
  assert.equal(t.last().text, "I was away for a bit. Say that again?");
});

test("groups, bots and somebody else's tap are ignored", async () => {
  const t = pretend();
  await t.text("send dad 5");
  const { id } = t.last(), before = t.said.length;
  await t.text("yes", { chat: { id: -100, type: "supergroup" } });
  await t.text("yes", { from: { id: 7, is_bot: true } });
  await t.tap("yes", id, { id: 8, is_bot: false, first_name: "Eve" });
  assert.deepEqual([t.paid.length, t.said.length], [0, before]);
});

test("over the limit asks for less, because this chat cannot ask for a face", async () => {
  const t = pretend();
  await t.text("send dad 60");
  assert.equal(t.last().text, "That's over your $50 a day. You can send $50 today. How much for Dad?");
  await t.text("yes");
  assert.deepEqual(t.paid, []);
  await t.text("40");
  await t.text("yes");
  await t.text("send sam 20");
  assert.equal(t.last().text, "That's over your $50 a day. You can send $10 more today. How much for Sam?");
  await t.text("how much more can i send today");
  assert.doesNotMatch(t.said.map((m) => m.text).join("\n"), /Face ID/);
  assert.deepEqual(t.paid, ["dad 4000"]);
});

test("two people never share money or a payment", async () => {
  const t = pretend();
  await t.text("send dad 5");
  const other = { chat: { id: 8, type: "private" }, from: { id: 8, is_bot: false, first_name: "Eve" } };
  await t.text("yes", other);
  assert.deepEqual(t.paid, []);
  await t.text("how much do i have left", other);
  assert.equal(t.last().text, "You have $100.");
});

test("start over gives a new account, but not while money is moving", async () => {
  let land = (_: Result) => {};
  const t = pretend({ sendOnYes: () => new Promise((r) => { land = r; }) });
  await t.text("send dad 5");
  t.drop("yes");
  await new Promise((r) => setTimeout(r, 5));
  t.drop("/new");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(t.last().text, "Wait for this one to land first.");
  assert.ok(t.said.some((m) => m.text === "Sending: $5 to Dad."));
  land({ status: "landed", receipt: "https://example.test/tx/1" });
  await t.bot.quiet();
  await t.text("/new");
  assert.match(t.last().text, /^Hi Ada\. You have \$100/);
  await t.text("how much do i have");
  assert.equal(t.last().text, "You have $100.");
});

test("a Yes from before starting over cannot approve the payment waiting now", async () => {
  const t = pretend();
  await t.text("send dad 5");
  const old = t.last().id;
  await t.text("/new");
  await t.text("send sam 7");
  await t.tap("yes", old);
  assert.deepEqual(t.paid, []);
  assert.equal(t.last().text, "Still waiting: $7 to Sam. Send it?");
  assert.equal(t.withYes().length, 1);
});

test("yes and start over sent together: the payment is finished first", async () => {
  const t = pretend();
  await t.text("send dad 5");
  t.drop("yes");
  t.drop("/new");
  await t.bot.quiet();
  assert.deepEqual(t.paid, ["dad 500"]);
  const all = t.said.map((m) => m.text), sent = all.indexOf("Sent. Dad has it.");
  assert.ok(sent > 0 && all.includes("You sent Dad $5."), all.join(" | "));
  assert.match(all.slice(sent).join("\n"), /Hi Ada\./);
});

test("one person cannot keep starting over", async () => {
  let accounts = 0;
  const t = pretend({ takeAccount: async () => { accounts++; return { account: "C", owner: {} as never }; } });
  for (let i = 0; i < 60; i++) { t.drop("/new"); t.drop("send dad 5"); }
  await t.bot.quiet();
  assert.ok(accounts <= 15, `${accounts}`);
  assert.equal(t.said.filter((m) => m.text === "Slow down a little. Try me again in a minute.").length, 1);
});

test("after a restart an old button says so", async () => {
  const t = pretend();
  await t.tap("yes", 99);
  assert.deepEqual([t.last().text, t.paid.length], ["That one's old, so I left it.", 0]);
});

test("the network being slow is said plainly, and never as sent", async () => {
  const t = pretend({ sendOnYes: async (_v, _o, tell) => { tell.leaving(); tell.slow(); return { status: "failed", why: "no line" }; } });
  await t.text("send dad 5");
  await t.text("yes");
  const all = t.said.map((m) => m.text);
  assert.ok(all.includes("The network is slow. I don't know yet if Dad has it. I'll text you when I do."));
  assert.ok(all.includes("Not sent: $5 to Dad."));
  assert.ok(!all.some((x) => /^Sent|You sent/.test(x)));
});
