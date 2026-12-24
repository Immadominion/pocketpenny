import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemo, type Money } from "../demo/demo.ts";
import { inMemory, type Keep } from "../keep.ts";
import type { Result } from "../pay/send.ts";
import { TelegramSaid, type Api } from "./api.ts";
import { createBot, type Message } from "./bot.ts";

type Said = { id: number; text: string; buttons: { text: string; url?: string }[] };

/** Telegram, pretended: message numbers count up in a chat, whoever writes. */
type Phone = { said: Said[]; next: number };
function pretend(over: Partial<Money> = {}, api_: Partial<Record<string, () => unknown>> = {}, keep: Keep = inMemory(), phone: Phone = { said: [], next: 1 }, app?: string) {
  const paid: string[] = [], { said } = phone, calls: string[] = [];
  let update = 1;
  const flat = (p: { reply_markup?: { inline_keyboard: Said["buttons"][] } }) => p.reply_markup?.inline_keyboard.flat() ?? [];
  const api = (async (method: string, p: never) => {
    calls.push(method);
    if (api_[method]) return api_[method]!();
    const q = p as { message_id: number; text: string };
    if (method === "sendMessage") { said.push({ id: phone.next, text: q.text, buttons: flat(p) }); return { message_id: phone.next++ }; }
    const m = said.find((x) => x.id === q.message_id);
    if (method === "editMessageText") Object.assign(m!, { text: q.text, buttons: flat(p) });
    if (method === "editMessageReplyMarkup") m!.buttons = flat(p);
    return true;
  }) as Api;
  const money: Money = {
    warmUp() {}, roomForOneMore: () => true,
    market: async () => ({ rateMicros: 934_632, euroRoom: 2_300, fresh: true }),
    takeAccount: async () => ({ account: "C", salt: "salt", owner: {} as never }),
    visitorFrom: (o) => ({ ...o, owner: {} as never }), begun: () => false, carryOn: async () => { throw new Error("nothing to carry on"); },
    sendOnYes: async (_v, o): Promise<Result> => { paid.push(`${o.person.id} ${o.cents}`); return { status: "landed", receipt: "https://example.test/tx/1", ...(o.eurCents != null ? { eurCents: 1_869 } : {}) }; },
    challengeFor: async () => { throw new Error("no faces here"); }, learnFace: async () => {}, passkeyFrom: () => { throw new Error("no faces here"); },
    ...over,
  };
  const demo = createDemo(money, keep), bot = createBot(demo, api, keep, { app });
  const me = { id: 7, is_bot: false, first_name: "Ada" }, chat = { id: 7, type: "private" };
  const message = (text: string | undefined, more: Partial<Message> = {}): Message => ({ message_id: phone.next++, date: Date.now() / 1_000, chat, from: me, text, ...more });
  return {
    bot, demo, keep, phone, paid, said, calls, me, chat, message,
    /** without waiting for Penny */
    drop: (text: string | undefined, more?: Partial<Message>) => bot.receive({ update_id: update++, message: message(text, more) }),
    async text(text: string | undefined, more?: Partial<Message>) { this.drop(text, more); await bot.quiet(); },
    async edit(text: string) { bot.receive({ update_id: update++, edited_message: message(text) }); await bot.quiet(); },
    async tap(data: string, id: number, from = me, where = chat) { bot.receive({ update_id: update++, callback_query: { id: "q", from, data, message: { message_id: id, chat: where } } }); await bot.quiet(); },
    /** Texts a code, and says the account is theirs. */
    async join(code: string) { await this.text(code); await this.tap("mine", said.at(-1)!.id); },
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
  const t = pretend({ takeAccount: async () => { accounts++; return { account: "C", salt: "salt", owner: {} as never }; } });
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

// ---------- the server stops and starts again ----------

const texted = (t: { said: Said[] }) => t.said.map((m) => m.text);

test("after a restart the same chat goes on, and the button from before still belongs to its payment", async () => {
  const t = pretend();
  await t.text("/start");
  await t.text("send dad 5");
  const old = t.last().id;
  await t.text("make it 7");
  const now = t.last().id, count = t.said.length;
  const back = pretend({}, {}, t.keep, t.phone);
  await back.bot.quiet();
  assert.equal(back.said.length, count, "nothing is said twice");
  await back.tap("yes", old);
  assert.deepEqual(back.paid, []);
  await back.tap("yes", now);
  assert.deepEqual(back.paid, ["dad 700"]);
  assert.equal(back.last().text, "Sent. Dad has it.");
});

test("stopped while a payment was moving: its line is finished and the end is told once", async () => {
  const t = pretend({ sendOnYes: (_v, _o, tell) => { tell.leaving(); return new Promise(() => {}); } });
  await t.text("send dad 5");
  t.drop("yes");
  while (!texted(t).includes("Sending: $5 to Dad.")) await new Promise((r) => setTimeout(r, 1));
  await new Promise((r) => setTimeout(r, 5));
  const back = pretend({ begun: () => true, carryOn: async () => ({ status: "landed", receipt: "https://example.test/tx/2" }) }, {}, t.keep, t.phone);
  await back.bot.quiet();
  assert.deepEqual(texted(back).slice(-2), ["You sent Dad $5.", "Sent. Dad has it."]);
  assert.equal(texted(back).filter((x) => /Dad has it/.test(x)).length, 1);
});

test("a line Telegram never answered for is sent later, and one it refuses is let go", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(setImmediate); };
  let trouble: number | undefined;
  const p = pretend();
  const deaf = pretend({}, { sendMessage: () => { if (trouble != null) throw new TelegramSaid(trouble, "no"); p.said.push({ id: 1, text: "ok", buttons: [] }); return { message_id: p.said.length }; } });
  trouble = 0;
  deaf.drop("hi");
  await settle();
  assert.equal(p.said.length, 0);
  trouble = undefined;
  t.mock.timers.tick(20_000);
  await settle();
  assert.equal(p.said.length, 1);
  trouble = 403;
  deaf.drop("hi");
  await settle();
  trouble = undefined;
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(p.said.length, 1);
});

// ---------- the same account as the app ----------

/** Texts the app's box, with the newest read-back on the screen. */
const inApp = (t: ReturnType<typeof pretend>, s: ReturnType<ReturnType<typeof pretend>["demo"]["open"]>, words: string) => {
  const on = t.demo.view(s).waiting?.id;
  return t.demo.text(s, "leo", words, (id) => id === on);
};

test("linked: one balance, one history, and money shows up in both", async () => {
  const t = pretend(), s = t.demo.open("home");
  await inApp(t, s, "send dad 5");
  await inApp(t, s, "yes");
  await t.bot.quiet();
  await t.text("/start");
  await t.join(`/start ${t.demo.linkCode(s, "leo").code.replace("-", "")}`);
  assert.equal(t.last().text, "Linked. You have $95, the same money as in the app.");
  await t.text("who did i pay");
  assert.equal(t.last().text, "$5 to Dad.");
  // words said in the app stay there. The money does not.
  await inApp(t, s, "send sam 10 for lunch");
  await t.bot.quiet();
  assert.equal(t.last().text, "$5 to Dad.");
  // so a yes from here cannot be for something they have not seen here
  await t.text("yes");
  assert.deepEqual([t.paid.length, t.last().text], [1, "Still waiting: $10 to Sam for lunch. Send it?"]);
  await inApp(t, s, "yes");
  await t.bot.quiet();
  assert.equal(t.last().text, "You sent Sam $10 for lunch.");
  assert.equal(t.withYes().length, 0);
  // and the app shows what was said here
  await t.text("send maya 20");
  await t.tap("yes", t.last().id);
  assert.deepEqual(t.paid, ["dad 500", "sam 1000", "maya 2000"]);
  assert.equal(t.demo.view(s).balance, 6_500);
  assert.ok(s.leo.some((l) => l.kind === "text" && l.from === "me" && l.text === "send maya 20"));
  assert.equal(s.leo.at(-1)!.kind === "text" && (s.leo.at(-1) as { text: string }).text, "Sent. Maya has it.");
});

test("linked as Maya: money from the app lands here, and nothing said here can send any", async () => {
  const t = pretend(), s = t.demo.open("home");
  await t.join(t.demo.linkCode(s, "maya").code.toLowerCase());
  assert.equal(t.last().text, "Linked. You're Maya now. I'll text you when money lands.");
  await inApp(t, s, "send maya 20 for dinner");
  await t.text("yes");
  await t.tap("yes", t.last().id);
  assert.deepEqual(t.paid, []);
  await inApp(t, s, "yes");
  await t.bot.quiet();
  assert.deepEqual([t.last().text, t.last().buttons], ["Leo sent you €18.69 for dinner.", [{ text: "Receipt", url: "https://example.test/tx/1" }]]);
  await t.text("who paid me");
  assert.equal(t.last().text, "Leo sent you €18.69 for dinner just now.");
});

test("guessing codes stops after five, a forwarded code is not theirs to use, and moving money comes first", async () => {
  const t = pretend(), s = t.demo.open("home"), { code } = t.demo.linkCode(s, "leo");
  await t.text(code, { forward_origin: {} });
  assert.equal(t.demo.linkedTo(7), undefined);
  for (let i = 0; i < 5; i++) await t.text("K7QM-4XPD");
  assert.equal(t.last().text, "That code doesn't work. It lasts ten minutes and works once. Get a new one in the app.");
  await t.text(code);
  assert.deepEqual([t.last().text, t.demo.linkedTo(7)], ["That's too many tries. Give it an hour.", undefined]);
  // a restart does not hand out five more
  const back = pretend({}, {}, t.keep, t.phone);
  await back.text(code);
  assert.equal(back.demo.linkedTo(7), undefined);

  // not even to somebody who has never done anything but guess
  const guesser = pretend(), g = guesser.demo.open("home");
  for (let i = 0; i < 5; i++) await guesser.text("K7QM-4XPD");
  const later = pretend({}, {}, guesser.keep, guesser.phone);
  await later.text(later.demo.linkCode(later.demo.find(g.id) ?? later.demo.open("home"), "leo").code);
  assert.deepEqual([later.last().text, later.demo.linkedTo(7)], ["That's too many tries. Give it an hour.", undefined]);

  const busy = pretend({ sendOnYes: () => new Promise(() => {}) }), b = busy.demo.open("home");
  await busy.text("send dad 5");
  busy.drop("yes");
  busy.drop(busy.demo.linkCode(b, "leo").code);
  const question = () => busy.said.find((m) => m.buttons.some((x) => x.text === "It's mine"));
  while (!question()) await new Promise((r) => setTimeout(r, 1));
  busy.bot.receive({ update_id: 99, callback_query: { id: "q", from: busy.me, data: "mine", message: { message_id: question()!.id, chat: busy.chat } } });
  while (!texted(busy).includes("Wait for this one to land first.")) await new Promise((r) => setTimeout(r, 1));
  assert.equal(busy.demo.linkedTo(7), undefined);
});

test("starting over in the app brings the chat along, and unlinking gives it its own account back", async () => {
  const t = pretend(), s = t.demo.open("home");
  await t.text("send dad 5");
  await t.join(t.demo.linkCode(s, "leo").code);
  assert.equal(t.withYes().length, 0, "the read-back from its own account is out of reach");
  await t.text("send sam 5");
  const old = t.last().id;
  await t.text("/new");
  assert.match(texted(t).join("\n"), /Start over in the app, and this chat comes along\./);
  const next = t.demo.open("home", s);
  await t.bot.quiet();
  assert.equal(t.last().text, "You started over in the app. You have $100.");
  await t.tap("yes", old);
  assert.deepEqual(t.paid, []);
  const count = t.said.length;
  await t.text("/unlink");
  assert.deepEqual(texted(t).slice(count), ["This chat isn't on that account anymore."]);
  assert.equal(t.demo.view(next).linked.leo, undefined);
  // its own five dollars to Dad are still waiting, but have to be read back again here
  await t.text("yes");
  assert.deepEqual([t.paid, t.last().text], [[], "Still waiting: $5 to Dad. Send it?"]);
});

test("over the limit, a linked chat points to the app for a face", async () => {
  for (const app of [undefined, "https://penny.test/app"]) {
    const t = pretend({}, {}, undefined, undefined, app), s = t.demo.open("home");
    await t.join(t.demo.linkCode(s, "leo").code);
    await t.text("send dad 60");
    assert.equal(t.last().text, `$60 to Dad. That's over your $50 a day. Use Face ID, or make it $50 or less.${app ? "" : " Face ID is in the app."}`);
    assert.deepEqual(t.last().buttons, app ? [{ text: "Use Face ID", url: app }] : []);
    assert.equal(t.demo.view(s).waiting!.needs, "face");
  }
});

test("a stranger's code moves nothing until they say the account is theirs", async () => {
  const t = pretend(), stranger = t.demo.open("home"), { code } = t.demo.linkCode(stranger, "leo");
  await t.text("send dad 5");
  const payment = t.last().id;
  // somebody sent them a link that opens Penny with a code in it
  await t.text(`/start ${code.replace("-", "")}`);
  const asked = t.last();
  assert.equal(asked.text, "This puts an app account in this chat. Whoever has that app sees what you text here. Is it yours?");
  assert.deepEqual([asked.buttons.map((b) => b.text), t.demo.linkedTo(7)], [["Not now", "It's mine"], undefined]);
  // typed words answer neither the code nor the five dollars
  for (const word of ["yes", "ok", "no"]) {
    await t.text(word);
    assert.deepEqual([t.last().text, t.demo.linkedTo(7), t.paid], ["Tap a button for that one.", undefined, []]);
  }
  await t.tap("not mine", asked.id);
  assert.deepEqual([t.last().text, asked.buttons], ["Okay, nothing changed.", []]);
  await t.tap("mine", asked.id);
  assert.equal(t.demo.linkedTo(7), undefined);
  await t.tap("yes", payment);
  assert.deepEqual(t.paid, ["dad 500"]);
});

test("a typed yes is only ever to the last thing Penny asked, and never links", async () => {
  // the question about the code was answered, so this yes is to nothing. The payment is read back again.
  const t = pretend(), s = t.demo.open("home");
  await t.text("send dad 5");
  await t.text(t.demo.linkCode(s, "leo").code);
  await t.tap("not mine", t.last().id);
  await t.text("yes");
  assert.deepEqual([t.paid, t.last().text], [[], "Still waiting: $5 to Dad. Send it?"]);
  await t.text("yes");
  assert.deepEqual([t.paid, t.demo.linkedTo(7)], [["dad 500"], undefined]);

  // two at once: the second was typed before the new read-back was there to see
  const u = pretend(), other = u.demo.open("home");
  await u.text("send dad 5");
  await u.text(u.demo.linkCode(other, "leo").code);
  await u.tap("not mine", u.last().id);
  u.drop("yes"); u.drop("yes");
  await u.text("how much do i have");
  assert.deepEqual(u.paid, []);

  // a payment asked for and approved in one breath, under an open question about a code
  const v = pretend(), third = v.demo.open("home");
  await v.text(v.demo.linkCode(third, "leo").code);
  v.drop("send dad 5"); v.drop("yes");
  await v.text("how much do i have");
  assert.deepEqual([v.paid, v.demo.linkedTo(7)], [[], undefined]);
  await v.text("yes");
  assert.deepEqual([v.paid, v.demo.linkedTo(7)], [["dad 500"], undefined]);

  // typed before the read-back was on the screen, but reaching Penny after it
  const x = pretend();
  await x.text("send dad 5");
  await x.text("yes", { message_id: x.last().id - 0.5 });
  assert.deepEqual([x.paid, x.last().text], [[], "Still waiting: $5 to Dad. Send it?"]);
  await x.text("yes");
  assert.deepEqual(x.paid, ["dad 500"]);

  // a payment approved with its button, then a stray ok
  const w = pretend(), fourth = w.demo.open("home");
  await w.text("send dad 5");
  const payment = w.last().id;
  await w.text(w.demo.linkCode(fourth, "leo").code);
  await w.tap("yes", payment);
  await w.text("ok");
  assert.deepEqual([w.paid, w.demo.linkedTo(7)], [["dad 500"], undefined]);
});

test("a code that ran out while they thought about it links nothing, and the question survives a restart", async (t) => {
  const p = pretend(), s = p.demo.open("home");
  await p.text(p.demo.linkCode(s, "leo").code);
  const asked = p.last().id, now = Date.now();
  const back = pretend({}, {}, p.keep, p.phone);
  t.mock.method(Date, "now", () => now + 11 * 60_000);
  await back.tap("mine", asked);
  assert.match(back.last().text, /^That code doesn't work\./);
  assert.equal(back.demo.linkedTo(7), undefined);
  t.mock.restoreAll();

  const q = pretend(), mine = q.demo.open("home");
  await q.text(q.demo.linkCode(mine, "maya").code);
  const again = pretend({}, {}, q.keep, q.phone);
  await again.tap("mine", again.last().id);
  assert.equal(again.demo.linkedTo(7)?.side, "maya");
});

test("where people are real, a chat opens no account: it needs one from the app", async () => {
  const t = pretend({
    openFor: async (_o, salt) => ({ account: `C ${salt}`, salt }), visitorFrom: (o) => o, passkeyFrom: () => ({ verifier: "V", publicKey: new Uint8Array(65) }),
    takeAccount: async () => { throw new Error("nobody gets one here"); },
  }, {}, undefined, undefined, "https://penny.test/app");
  for (const words of ["/start", "hi", "send maya 20", "yes", "/new", "/start group"]) {
    await t.text(words);
    assert.match(t.last().text, /^I don't know you yet\. Ask a friend/, words);
    assert.deepEqual(t.last().buttons, [{ text: "Open Penny", url: "https://penny.test/app" }]);
  }
  assert.equal(t.demo.members().length, 0);

  const enroll = (name: string, friends: { chat: string; name: string }[]) =>
    t.demo.enroll({ name, coin: "USD", salt: name, friends }, { credentialId: name, publicKey: "" }, { most: 20_000, balance: 9_000 });
  const ben = enroll("Ben", []), ada = enroll("Ada", [{ chat: ben.id, name: "Benji" }]);
  await t.join(t.demo.linkCode(ada, "leo").code);
  await t.text("/new");
  assert.equal(t.last().text, "Tell me who and how much. Like: send benji 20 for dinner.", "nothing starts over");
  await t.text("send maya 20");
  assert.match(t.last().text, /^I don't know Maya yet/);
  await t.text("send benji 5 for coffee");
  assert.equal(t.last().text, "$5 to Benji for coffee. Send it?");
  await t.text("yes");
  while (t.demo.moving(ada)) await new Promise((r) => setTimeout(r, 1));
  await t.bot.quiet();
  assert.deepEqual([t.paid, ben.account.balance], [[`m ${ben.id} 500`], 9_500]);
  assert.ok(t.said.some((m) => m.text === "You sent Benji $5 for coffee."));
  assert.ok(!t.said.some((m) => /\$100|test money/.test(m.text)));
});
