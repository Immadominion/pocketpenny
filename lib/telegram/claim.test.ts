// Money for a Telegram username. The way to get it only ever goes into that person's own chat.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Handle } from "../handles.ts";
import { inMemory } from "../keep.ts";
import { comes, done, moneyOf, phone, pretend, rich, tick, yes, type Net, type P } from "../accounts/pretend.ts";
import type { Member } from "../accounts/accounts.ts";
import { TelegramSaid, type Api } from "./api.ts";
import { createBot, type Who } from "./bot.ts";

const SITE = "https://pennywise.test";
const LEO: Who = { id: 7, is_bot: false, first_name: "Leo", username: "Leo_Test" }, EVE: Who = { id: 8, is_bot: false, first_name: "Eve", username: "eve_test" };
const leo: Handle = { app: "telegram", name: "leo_test" };
type Said = { chat: number; text: string; button?: { text: string; url?: string } };

function telegram({ site = SITE, keep = inMemory(), net = {} }: { site?: string; keep?: ReturnType<typeof inMemory>; net?: Net } = {}) {
  const said: Said[] = [], users = new Map<number, Who>([[7, { ...LEO }], [8, { ...EVE }]]), blocked = new Set<number>();
  let next = 1;
  const api = (async (method: string, q: { chat_id: number; text: string; reply_markup?: { inline_keyboard: Said["button"][][] } }) => {
    if (method === "getChat") { const u = users.get(q.chat_id); if (!u) throw new TelegramSaid(400, "chat not found"); return u; }
    if (method !== "sendMessage") return true;
    if (blocked.has(q.chat_id)) throw new TelegramSaid(403, "blocked");
    said.push({ chat: q.chat_id, text: q.text, button: q.reply_markup?.inline_keyboard[0]?.at(-1) });
    return { message_id: next++ };
  }) as Api;
  const p = pretend({ open: true, most: 30, keep, net });
  const bot = createBot(p.accounts, api, keep, { app: `${site}/app`, names: p.m.names, site, me: () => "pretend_pennywise" });
  p.m.names.asks("telegram", async (uid) => { const u = users.get(Number(uid)); return u && (u.username ?? null); });
  const texts = async (who: Who, text: string, more: object = {}) => {
    void bot.receive({ update_id: next, message: { message_id: next++, date: Date.now() / 1_000, chat: { id: who.id, type: "private" }, from: who, text, ...more } });
    await bot.quiet();
  };
  return { p, keep, net, bot, said, users, blocked, texts, to: (who: Who) => said.filter((x) => x.chat === who.id) };
}
async function aside(p: P, s: Member, cents = 1_000, note?: string) {
  await p.m.pay(s, leo, cents, note);
  yes(p, s);
  await tick(5);
  return s.account.held.at(-1)!;
}
/** Their usernames, without when they showed them. */
const shown = (s: { me: { handles?: { at?: number }[] } }) => s.me.handles!.map(({ at, ...h }) => (assert.ok(at), h));
const ticketIn = (url = "") => /#in=([\w-]+)/.exec(url)?.[1];

test("they press Start: hello, what waits, and a button only they get", async () => {
  const t = telegram(), maya = await rich(t.p, "Maya"), { code } = await aside(t.p, maya, 1_000, "lunch");
  assert.equal(maya.account.held[0].told, undefined, "we have no chat with them yet");
  await t.texts(LEO, `/start c_${code}`);
  const [hello] = t.to(LEO);
  assert.equal(hello.text, "Hello Leo. Maya sent you 1,000 pennies ($10) for lunch.");
  assert.equal(hello.button!.text, "Get my 1,000 pennies");
  assert.match(hello.button!.url!, /^https:\/\/pennywise\.test\/claim#in=[\w-]{43}&c=[\w-]{22}$/);
  assert.ok(hello.button!.url!.endsWith(`&c=${code}`));
  const mine = comes(t.p, "Leo", { link: ticketIn(hello.button!.url) });
  await tick(5);
  await done(t.p, maya, mine);
  assert.equal(mine.account.balance, 1_000);
  assert.deepEqual(shown(mine), [{ ...leo, uid: "7" }]);
  assert.ok(!JSON.stringify(t.keep.all("telegram chat")).includes(ticketIn(hello.button!.url)!), "and it is not in the file");
});

test("pressing Start on somebody else's link proves nothing to whoever sent it, and gets the money to nobody else", async () => {
  const t = telegram(), maya = await rich(t.p, "Maya"), { code } = await aside(t.p, maya);
  // Eve opens the claim page, and sends Leo the link it gave her
  assert.deepEqual(t.p.m.guest({ claim: code }).proved, []);
  await t.texts(LEO, `/start c_${code}`);
  assert.deepEqual(t.p.m.guest({ claim: code }).proved, [], "her page knows nothing more than before");
  assert.equal(t.to(EVE).length, 0);
  // and when she presses Start herself, all she gets is a ticket for her own name
  await t.texts(EVE, `/start c_${code}`);
  assert.equal(t.to(EVE)[0].text, "Hello Eve. Tap to go on.");
  const ticket = ticketIn(t.to(EVE)[0].button!.url);
  assert.deepEqual(t.p.m.guest({ link: ticket }).proved, [{ app: "telegram", name: "eve_test" }]);
  assert.deepEqual(t.p.m.guest({ link: ticket }).waiting, []);
  assert.deepEqual(t.p.m.guest({ ticket }).proved, [], "and nobody logs in with it, because it can be passed on");
  const eve = comes(t.p, "Eve", { link: ticket });
  await tick(5);
  await done(t.p, maya, eve);
  assert.deepEqual([eve.account.balance, maya.account.held.length], [0, 1]);
});

test("the name went to somebody else while the ticket was still good: the money stays for whoever has it now", async () => {
  const t = telegram(), maya = await rich(t.p, "Maya");
  await aside(t.p, maya);
  await t.texts(LEO, "/start in");
  const ticket = ticketIn(t.to(LEO)[0].button!.url);
  t.users.get(7)!.username = "leo_new";
  const before = comes(t.p, "Leo", { link: ticket });
  await tick(5);
  await done(t.p, maya, before);
  assert.deepEqual([before.account.balance, maya.account.held.length, shown(before)], [0, 1, [{ app: "telegram", name: "leo_new", uid: "7" }]]);
  // Telegram says nothing at all: it waits, and nobody loses it
  t.users.delete(7);
  await t.p.m.pay(maya, { app: "telegram", name: "eve_test" }, 500);
  yes(t.p, maya);
  await t.texts(EVE, "hi");
  const hers = ticketIn(t.to(EVE).at(-1)!.button!.url), user = t.users.get(8)!;
  t.users.delete(8);
  const eve = comes(t.p, "Eve", { link: hers });
  await tick(5);
  assert.deepEqual([eve.account.balance, maya.account.held.length], [0, 2]);
  t.users.set(8, user);
  await t.p.m.fetch(eve, 0);
  await done(t.p, maya, eve);
  assert.deepEqual([eve.account.balance, maya.account.held.length], [500, 1]);
});

test("whatever they text, they hear what waits. With nothing waiting it is the old answer, and Start from the app gives a way on", async () => {
  const t = telegram(), maya = await rich(t.p, "Maya"), kim = await rich(t.p, "Kim");
  await t.texts(LEO, "hi");
  assert.match(t.to(LEO).at(-1)!.text, /^I don't know you yet/);
  await t.texts(LEO, "/start");
  assert.match(t.to(LEO).at(-1)!.text, /^I don't know you yet/);
  await t.texts(LEO, "/start in");
  assert.equal(t.to(LEO).at(-1)!.text, "Hello Leo. Tap to go on.");
  await aside(t.p, maya, 1_000, "lunch");
  await aside(t.p, kim, 550);
  await t.texts(LEO, "hello?");
  assert.deepEqual([t.to(LEO).at(-1)!.text, t.to(LEO).at(-1)!.button!.text], ["Hello Leo. Maya sent you 1,000 pennies ($10) for lunch. Kim sent you 550 pennies ($5.50).", "Get my 1,550 pennies"]);
  // a forward is not them, and an old text is from before
  const count = t.said.length;
  await t.texts(LEO, "/start in", { forward_origin: {} });
  assert.match(t.said.at(-1)!.text, /^I don't know you yet/);
  await t.texts(LEO, "/start in", { date: Date.now() / 1_000 - 3_600 });
  assert.ok(!t.said.slice(count).some((x) => ticketIn(x.button?.url)));
});

test("somebody we have a chat with hears it right away, unless the name is somebody else's by now", async () => {
  const t = telegram(), maya = await rich(t.p, "Maya");
  await t.texts(LEO, "hi");
  const held = await aside(t.p, maya, 1_000, "lunch");
  await t.bot.quiet();
  assert.equal(t.to(LEO).at(-1)!.text, "Hello Leo. Maya sent you 1,000 pennies ($10) for lunch.");
  assert.equal(t.p.accounts.view(maya).held[0].told, true);
  t.p.m.callBack(maya, held.id);
  // he goes by another name now, so what comes for the old one is not for him
  t.users.get(7)!.username = "leo_new";
  const count = t.said.length;
  await aside(t.p, maya, 2_000);
  await t.bot.quiet();
  assert.deepEqual([t.said.length, t.p.accounts.view(maya).held[0].told], [count, undefined]);
});

test("after a restart we still know who we can write to, and one who blocked us is not called told", async () => {
  const keep = inMemory(), net: Net = {}, before = telegram({ keep, net });
  await rich(before.p, "Maya");
  await before.texts(LEO, "hi");
  await before.texts(EVE, "hi");
  const t = telegram({ keep, net }), maya = t.p.accounts.all()[0];
  t.blocked.add(8);
  await aside(t.p, maya);
  await t.p.m.pay(maya, { app: "telegram", name: "eve_test" }, 500);
  yes(t.p, maya);
  await tick(5);
  await t.bot.quiet();
  assert.equal(t.to(LEO).length, 1);
  assert.deepEqual(maya.account.held.map((h) => h.told), [true, undefined]);
});

test("sending and calling back over and over does not make us write to them over and over", async () => {
  const t = telegram(), maya = await rich(t.p, "Maya");
  await t.texts(LEO, "hi");
  for (let i = 0; i < 9; i++) { t.p.m.callBack(maya, (await aside(t.p, maya)).id); await t.bot.quiet(); }
  assert.ok(t.to(LEO).filter((x) => /sent you/.test(x.text)).length <= 5);
});

test("without a username they hear how to get one", async () => {
  const t = telegram(), zoe: Who = { id: 9, is_bot: false, first_name: "Zoe" };
  await t.texts(zoe, "/start in");
  assert.equal(t.said.at(-1)!.text, "Hello Zoe. You need a username first. Pick one in Telegram's settings, then come back and text me.");
  assert.equal(t.said.at(-1)!.button, undefined);
});

test("on your own machine the link is in the text, because Telegram takes no such button", async () => {
  const t = telegram({ site: "http://localhost:5210" });
  await t.texts(LEO, "/start in");
  assert.match(t.said.at(-1)!.text, /^Hello Leo\. Tap to go on\.\nhttp:\/\/localhost:5210\/claim#in=[\w-]{43}$/);
  assert.equal(t.said.at(-1)!.button, undefined);
});

test("a chat that is on an account: the username is theirs, and what waits for it lands", async () => {
  const t = telegram(), maya = await rich(t.p, "Maya"), mine = comes(t.p, "Leo", { ph: phone("leo") });
  t.p.accounts.link(t.p.accounts.linkCode(mine).code, 7, "Leo");
  await t.texts(LEO, "hi");
  await aside(t.p, maya, 1_000, "lunch");
  await t.bot.quiet();
  await done(t.p, maya, mine);
  await t.bot.quiet();
  assert.deepEqual([mine.account.balance, shown(mine)], [1_000, [{ ...leo, uid: "7" }]]);
  assert.equal(t.to(LEO).at(-1)!.text, "Maya sent you 1,000 pennies ($10) for lunch.");
  assert.ok(!t.to(LEO).some((x) => ticketIn(x.button?.url)));
  await t.texts(LEO, "/start in");
  assert.equal(t.to(LEO).at(-1)!.text, "@leo_test on Telegram is yours here. Anyone can pay you by it.");
});

test("a sender who is linked reads in the chat how it goes on", async () => {
  const t = telegram(), maya = await rich(t.p, "Maya"), who: Who = { id: 5, is_bot: false, first_name: "Maya" };
  t.p.accounts.link(t.p.accounts.linkCode(maya).code, 5, "Maya");
  await t.texts(who, "/help");
  await t.p.m.pay(maya, leo, 1_000, "lunch");
  yes(t.p, maya);
  await t.bot.quiet();
  assert.equal(t.to(who).at(-1)!.text, "Set aside: 1,000 pennies ($10) to @leo_test for lunch.");
  assert.equal(moneyOf(maya)[0].status, "held");
});

test("a text that waited while we were away says nothing about who has a username now", async () => {
  const t = telegram(), mine = comes(t.p, "Leo", { link: t.p.m.names.links.make({ ...leo, uid: "7" }) });
  await tick(5);
  const late = (from: typeof EVE, date: number) => t.bot.receive({ update_id: 9_000 + date % 7, message: { message_id: 900, date, from, chat: { id: from.id, type: "private" }, text: "hi" } });
  await late({ ...EVE, username: "leo_test" }, Date.now() / 1_000 - 3_600);
  assert.deepEqual(shown(mine), [{ ...leo, uid: "7" }]);
  await late({ ...EVE, username: "leo_test" }, Date.now() / 1_000);
  assert.deepEqual(shown(mine), [], "just now, it does");
  await t.bot.quiet();
});
