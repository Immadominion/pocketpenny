// Paying with a post on X. Everybody here is made up, and the real X is never asked anything.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comes, done, last, moneyOf, pretend, refused, rich, tick, type P } from "../accounts/pretend.ts";
import type { Member } from "../accounts/accounts.ts";
import { inMemory, type Keep } from "../keep.ts";
import { createApi, Lost, passIn, XSaid, type Api, type Pass } from "./api.ts";
import { byPosts, createBot, idAt, type Bot } from "./bot.ts";

const PENNY = { id: "1", name: "heypocketpenny" }, ADA = { id: "20", name: "ada_test" }, LEO = { id: "30", name: "leo_test" }, BO = { id: "40", name: "bo_test" };
type Somebody = typeof ADA;
type World = { p: P; bot: Bot; said: { to: string; text: string; once: string; without: string[] }[]; feed: object[]; api: Api; asked: string[] };
function world(p = pretend({ open: true, apps: ["x"], most: 60 }), api: Partial<Api> = {}): World {
  const said: World["said"] = [], feed: object[] = [], asked: string[] = [];
  const x: Api = {
    mentions: async (_, { after }) => { asked.push(after); return { posts: feed.filter((f) => BigInt((f as { id: string }).id) > BigInt(after)).reverse(), people: new Map([PENNY, ADA, LEO, BO].map((w) => [w.id, w.name])) }; },
    reply: async (to, text, once, without = []) => void said.push({ to, text, once, without }), ...api,
  };
  return { p, said, feed, asked, api: x, bot: createBot({ accounts: p.accounts, names: p.m.names, api: x, keep: p.keep, me: PENNY }) };
}
/** A post, the way X hands it over. Every name in it is linked, unless it is nobody's. */
let n = 0;
const posted = (by: Somebody, text: string, more: Record<string, unknown> = {}, at = Date.now()) => {
  const id = `${BigInt(idAt(at)) + BigInt(++n)}`;
  return {
    id, text, author_id: by.id, created_at: new Date(at).toISOString(), display_text_range: [0, text.length], edit_history_tweet_ids: [id],
    entities: { mentions: [PENNY, ADA, LEO, BO].filter((w) => text.includes(`@${w.name}`)).map((w) => ({ id: w.id, username: w.name })) }, ...more,
  };
};
async function sees(w: World, ...posts: object[]) { w.feed.push(...posts); await w.bot.look(); await tick(); await done(w.p, ...w.p.accounts.all()); await tick(); await w.bot.said(); }
const isOnX = (p: P, s: Member, who: Somebody) => assert.equal(p.m.names.take(s, { app: "x", name: who.name, uid: who.id }, true), undefined);
/** Ada has $100 and showed us her X, so she can pay with a post. */
async function ada(w: World, on = true) {
  const s = await rich(w.p, "Ada");
  isOnX(w.p, s, ADA);
  if (!on) w.p.m.posts(s, false);
  return s;
}

test("a post pays somebody who is here, once, and says so under it", async () => {
  const w = world(), a = await ada(w), leo = comes(w.p, "Leo");
  isOnX(w.p, leo, LEO);
  const one = posted(ADA, "@heypocketpenny send $5 to @leo_test for lunch");
  await sees(w, one);
  await sees(w);
  assert.deepEqual(w.p.orders.map((o) => o.cents), [500]);
  assert.deepEqual([a.account.balance, leo.account.balance], [9_500, 500]);
  assert.equal(w.said.length, 1);
  assert.match(w.said[0].text, /leo_test/);
  assert.match(w.said[0].text, /\$5/);
  assert.ok(!/lunch|@|http|95/.test(w.said[0].text), "not a word more than everybody could read already");
  assert.deepEqual([w.said[0].to, w.said[0].without], [one.id, [LEO.id]]);
  const [got] = moneyOf(leo), [gave] = moneyOf(a);
  assert.deepEqual([got.name, got.note, got.person], ["@ada_test on X", "lunch", undefined], "not her own name, which she never showed him");
  assert.deepEqual([gave.status, gave.name, gave.person], ["landed", "@leo_test on X", leo.id]);
});

test("somebody who is not here yet has a week to come for it", async () => {
  const w = world(), a = await ada(w);
  await sees(w, posted(ADA, "@heypocketpenny send @leo_test $5"));
  assert.deepEqual([w.p.orders.length, a.account.balance, a.account.held.length, a.account.held[0].to], [0, 9_500, 1, { app: "x", name: "leo_test" }]);
  assert.match(w.said[0].text, /log in with X/);
  const leo = comes(w.p, "Leo", { ticket: w.p.m.names.ticket({ app: "x", name: "leo_test", uid: LEO.id }) });
  await done(w.p, a, leo);
  assert.deepEqual([a.account.held.length, leo.account.balance, w.said.length], [0, 500, 1]);
  assert.equal(last(a), "Leo has your 500 pennies ($5).");
});

test("it is on once they show us an X, only from that one, and off stays off", async () => {
  const w = world(), a = await ada(w);
  assert.deepEqual([w.p.m.view(a).me.posts, w.p.m.view(a).me.newPosts], ["ada_test", true], "it came on by itself, so they hear that");
  w.p.m.sawPosts(a);
  assert.deepEqual([w.p.m.view(a).me.posts, w.p.m.view(a).me.newPosts], ["ada_test", undefined]);
  w.p.m.posts(a, false);
  assert.throws(() => w.p.m.posts(comes(w.p, "Cy"), true), refused(/Connect your X/));
  await sees(w, posted(ADA, "@heypocketpenny send $5 to @leo_test"));
  assert.match(w.said[0].text, /is off/);
  await sees(w, posted(BO, "@heypocketpenny send $5 to @leo_test"), posted(BO, "@heypocketpenny send $6 to @leo_test"));
  assert.match(w.said[1].text, /need a Pocketpenny/);
  assert.equal(w.said.length, 2, "a stranger hears it once a day");
  // off is off, whichever they show us after that
  w.p.m.names.leave(a, { app: "x", name: "ada_test" });
  isOnX(w.p, a, ADA);
  assert.equal(w.p.m.view(a).me.posts, undefined);
  w.p.m.posts(a, true);
  assert.equal(w.p.m.view(a).me.posts, "ada_test");
  isOnX(w.p, a, BO);
  await sees(w, posted(BO, "@heypocketpenny send $5 to @leo_test"));
  assert.match(w.said[2].text, /off for this X/, "a second one does not pay");
  // turned on by nobody, it follows the X they have
  w.p.m.names.leave(a, { app: "x", name: "ada_test" });
  assert.equal(w.p.m.view(a).me.posts, undefined);
  assert.deepEqual([w.p.orders.length, a.account.held.length, a.account.balance], [0, 0, 10_000]);
});

test("an edit never pays again, but it can make an order right", async () => {
  const w = world(), a = await ada(w), one = posted(ADA, "@heypocketpenny send $5 to @leo_test");
  await sees(w, one);
  const edited = posted(ADA, "@heypocketpenny send $9 to @leo_test");
  await sees(w, { ...edited, edit_history_tweet_ids: [one.id, edited.id] });
  assert.deepEqual([a.account.held.length, a.account.balance, w.said.length], [1, 9_500, 1]);
  const wrong = posted(ADA, "@heypocketpenny send a bit to @bo_test"), right = posted(ADA, "@heypocketpenny send $3 to @bo_test"), again = posted(ADA, "@heypocketpenny send $4 to @bo_test");
  await sees(w, wrong);
  assert.match(w.said[1].text, /^I didn't get all of that, so I sent nothing/);
  await sees(w, { ...right, edit_history_tweet_ids: [wrong.id, right.id] });
  await sees(w, { ...again, edit_history_tweet_ids: [wrong.id, right.id, again.id] });
  assert.deepEqual(a.account.held.map((h) => h.cents), [500, 300]);
  await sees(w, posted(ADA, "@heypocketpenny send $2 to @bo_test", { edit_history_tweet_ids: undefined }));
  assert.equal(a.account.held.length, 2, "X does not say what it was before, so it pays nobody");
});

test("a link that puts somebody else's X on an account does not let it spend", async () => {
  const w = world(), a = await rich(w.p, "Ada"), theirs = () => w.p.m.names.links.make({ app: "x", name: BO.name, uid: BO.id });
  // however it got there: "that's me" by mistake, or an account opened from the link
  w.p.m.names.redeemLink(a, theirs());
  assert.deepEqual([a.me.handles?.length, a.me.posts], [1, undefined]);
  await sees(w, posted(BO, "@heypocketpenny send $5 to @leo_test"));
  assert.deepEqual([a.account.held.length, a.account.balance], [0, 10_000]);
  // and the switch does not pick it either, with or without one of her own
  assert.equal(w.p.m.view(a).me.canPost, undefined);
  assert.throws(() => w.p.m.posts(a, true), refused(/Connect your X/));
  isOnX(w.p, a, ADA);
  w.p.m.posts(a, false);
  w.p.m.posts(a, true);
  assert.equal(w.p.m.view(a).me.posts, "ada_test");
  // her own, with a new name or shown again by a link, is still her own
  w.p.m.names.nowCalled("x", ADA.id, "ada_new");
  w.p.m.names.redeemLink(a, w.p.m.names.links.make({ app: "x", name: "ada_new", uid: ADA.id }));
  w.p.m.posts(a, true);
  assert.equal(w.p.m.view(a).me.posts, "ada_new");
  w.p.m.names.leave(a, { app: "x", name: "ada_new" });
  w.p.m.names.leave(a, { app: "x", name: BO.name });
  assert.equal(comes(w.p, "Cy", { link: theirs() }).me.posts, undefined);
  // the same from their own browser, where they signed in to X themselves
  assert.equal(comes(w.p, "Dee", { ticket: w.p.m.names.ticket({ app: "x", name: "dee_test", uid: "77" }) }).me.posts, "77");
  w.p.m.names.redeem(a, w.p.m.names.ticket({ app: "x", name: ADA.name, uid: ADA.id }), true);
  assert.equal(a.me.posts, ADA.id);
});

test("they pick how much posts can send, and their limit for everything still counts", async () => {
  const w = world(), a = await ada(w);
  assert.equal(w.p.m.view(a).me.postsUpTo, 2_000);
  w.p.m.postsMost(a, 500);
  await sees(w, posted(ADA, "@heypocketpenny send $6 to @leo_test"));
  assert.match(w.p.m.view(a).me.unpaid!, /^Your posts can send \$5 a day, and you have \$5 of that left\. You can change that/);
  w.p.m.postsMost(a, 3_000);
  await sees(w, posted(ADA, "@heypocketpenny send $25 to @leo_test"));
  assert.deepEqual(a.account.held.map((h) => h.cents), [2_500]);
  for (const [said, is] of [[9_999_999, a.account.dailyLimit], [0, 100], [-5, 100]]) { w.p.m.postsMost(a, said); assert.equal(w.p.m.view(a).me.postsUpTo, is); }
});

test("twenty dollars a day, and why it did not go is only for them", async () => {
  const w = world(), a = await ada(w);
  await sees(w, posted(ADA, "@heypocketpenny send $15 to @leo_test"), posted(ADA, "@heypocketpenny send $6 to @bo_test"), posted(ADA, "@heypocketpenny send $5 to @bo_test"));
  assert.deepEqual([a.account.held.map((h) => h.cents), byPosts(a)], [[1_500, 500], 2_000]);
  assert.ok(a.lines.some((l) => l.kind === "text" && l.text === "Your post on X paid nobody. Your posts can send $20 a day, and you have $5 of that left. You can change that on your page."));
  assert.equal(w.said[1].text, "That one didn't go. Your Pocketpenny says why.");
  assert.equal(w.p.m.view(a).me.unpaid, undefined, "the one after it went, so that is over");
  await sees(w, posted(ADA, "@heypocketpenny send a penny to @leo_test"));
  assert.match(last(a), /gone for today/);
  assert.match(w.p.m.view(a).me.unpaid!, /gone for today/);
  w.p.m.sawWhy(a);
  assert.equal(w.p.m.view(a).me.unpaid, undefined);
  a.account = { ...a.account, balance: 100, held: [] };
  await sees(w, posted(ADA, "@heypocketpenny send $2 to @leo_test"));
  assert.equal(last(a), "Your post on X paid nobody. You have 100 pennies ($1).");
  assert.ok(w.said.every((s) => !/\$20|\$1\b|left/.test(s.text)));
});

test("what is old is not paid, and what is very old is not even answered", async () => {
  const w = world(), a = await ada(w), text = "@heypocketpenny send $5 to @leo_test", ago = (minutes: number) => Date.now() - minutes * 60_000;
  w.p.keep.put("x 1", "after", { id: idAt(ago(600)) });
  await sees(w, posted(ADA, text, {}, ago(500)), posted(ADA, text, {}, ago(20)), posted(ADA, text, {}, ago(1)));
  assert.equal(w.said.length, 2);
  assert.match(w.said[0].text, /^I was away/);
  assert.equal(a.account.held.length, 1);
});

test("whoever says stop is left alone, until they say start", async () => {
  const w = world(), a = await ada(w);
  await sees(w, posted(ADA, "@heypocketpenny stop"), posted(ADA, "@heypocketpenny send $5 to @leo_test"));
  assert.deepEqual([w.said.length, a.account.held.length], [0, 1], "it still does as they say");
  await sees(w, posted(ADA, "@heypocketpenny start"), posted(ADA, "@heypocketpenny send $5 to @leo_test"));
  assert.equal(w.said.length, 1);
});

test("a username goes with whoever has it now, by X's own word", async () => {
  const w = world(), a = await ada(w), old = comes(w.p, "Old");
  assert.equal(w.p.m.names.take(old, { app: "x", name: "leo_test", uid: "31" }), undefined);
  await sees(w, posted(ADA, "@heypocketpenny send $5 to @leo_test"));
  assert.deepEqual([old.account.balance, a.account.held.length, old.me.handles], [0, 1, []], "it waits for the one who has it");
  // Penny goes by what X calls her today
  await sees(w, posted(ADA, "@pennynow send $5 to @leo_test", { entities: { mentions: [{ id: "1", username: "pennynow" }, { id: "30", username: "leo_test" }] } }));
  assert.equal(a.account.held.length, 2);
});

test("a restart in the middle: it is carried on, answered once, and never paid twice", async () => {
  const keep = inMemory(), net = {};
  const first = pretend({ open: true, apps: ["x"], most: 60, keep, net, money: { sendOnYes: () => new Promise(() => {}) } }), w = world(first), a = await ada(w), leo = comes(first, "Leo");
  isOnX(first, leo, LEO);
  await tick();
  const one = posted(ADA, "@heypocketpenny send $5 to @leo_test"), two = posted(ADA, "@heypocketpenny send $2 to @leo_test");
  w.feed.push(one);
  await w.bot.look();
  await tick(5);
  assert.equal(w.said.length, 0, "it is still on its way");
  // written down, and then the power went before it became a payment
  keep.put("x 1 post", two.id, { by: ADA.id, at: Date.now(), post: two.id, step: "going", who: a.id, to: LEO, cents: 200 });

  const second = pretend({ open: true, apps: ["x"], most: 60, keep, net }), v = world(second);
  v.feed.push(one, two);
  await sees(v);
  assert.deepEqual(second.orders.map((o) => o.cents), [500]);
  assert.deepEqual(v.said.map((s) => [s.to, /didn't go/.test(s.text)]).sort(), [[one.id, false], [two.id, true]].sort());
  const third = world(pretend({ open: true, apps: ["x"], most: 60, keep, net }));
  third.feed.push(one, two);
  await sees(third);
  assert.deepEqual([third.p.orders.length, third.said.length], [0, 0]);
});

test("a restart just after it was set aside: it is still waiting, and nobody is told to post it again", async () => {
  const keep = inMemory(), first = pretend({ open: true, apps: ["x"], most: 60, keep }), w = world(first), a = await ada(w), one = posted(ADA, "@heypocketpenny send $5 to @leo_test");
  await sees(w, one);
  const note = keep.get<object>("x 1 post", one.id)!;
  // the power went before that was written down
  keep.put("x 1 post", one.id, { ...note, step: "going" });
  const v = world(pretend({ open: true, apps: ["x"], most: 60, keep }));
  await sees(v, one);
  assert.equal(v.said.length, 1);
  assert.match(v.said[0].text, /log in with X/);
  assert.equal(v.p.accounts.find(a.id)!.account.held.length, 1);
});

test("a payment that did not go is said so, and nothing is read back in the app", async () => {
  const p = pretend({ open: true, apps: ["x"], most: 60, money: { sendOnYes: async () => ({ status: "failed", why: "refused" }) } }), w = world(p), a = await ada(w), leo = comes(p, "Leo");
  isOnX(p, leo, LEO);
  await sees(w, posted(ADA, "@heypocketpenny send $5 to @leo_test"));
  assert.match(w.said[0].text, /nothing left your account/);
  assert.deepEqual([a.account.balance, a.account.draft, byPosts(a)], [10_000, null, 0]);
});

test("it reads no more in a day than we want to pay for, and looks back a minute", async () => {
  const w = world();
  await sees(w, ...Array.from({ length: 299 }, () => posted(BO, "@heypocketpenny hello")));
  await sees(w, posted(BO, "@heypocketpenny hello"));
  const { length } = w.asked;
  await sees(w, posted(BO, "@heypocketpenny hello"));
  assert.equal(w.asked.length, length, "not asked anymore");
  assert.ok(BigInt(w.asked[1]) < BigInt((w.feed[298] as { id: string }).id));
  assert.equal(w.said.length, 0);
});

test("X says no to an answer: the payment stands, and it is not tried again", async () => {
  let tries = 0;
  const w = world(undefined, { reply: async () => { tries++; throw new XSaid(403, "reply: 403"); } }), a = await ada(w);
  await sees(w, posted(ADA, "@heypocketpenny send $5 to @leo_test"));
  await sees(w);
  assert.deepEqual([tries, a.account.held.length], [1, 1]);
});

test("signing out everywhere ends it, whoever turned it on", async () => {
  const w = world(), a = await rich(w.p, "Ada");
  // somebody at her open browser puts their own X on it
  isOnX(w.p, a, BO);
  assert.equal(a.me.posts, BO.id);
  w.p.m.signOut(a, w.p.m.letIn(a), true);
  await sees(w, posted(BO, "@heypocketpenny send $20 to @leo_test"));
  assert.deepEqual([a.me.posts, a.account.held.length, a.account.balance], [undefined, 0, 10_000]);
  // that X is still in the list, but the switch does not take it up again. Hers does, once she signs in to it
  assert.throws(() => w.p.m.posts(a, true), refused(/Connect your X/));
  isOnX(w.p, a, ADA);
  assert.equal(w.p.m.view(a).me.posts, "ada_test");
  // whatever is written down, only an X that was shown from here pays
  a.me.posts = BO.id;
  await sees(w, posted(BO, "@heypocketpenny send $20 to @leo_test"));
  assert.equal(a.account.held.length, 0);
});

test("what an edit took back is not paid, even when X shows both", async () => {
  const w = world(), a = await ada(w), one = posted(ADA, "@heypocketpenny send $5 to @leo_test"), two = posted(ADA, "never mind"), both = { edit_history_tweet_ids: [one.id, two.id] };
  await sees(w, { ...one, ...both }, { ...two, ...both });
  assert.deepEqual([a.account.held.length, w.said.length], [0, 0]);
});

test("somebody with nothing cannot look up who is here", async () => {
  const w = world(), leo = comes(w.p, "Leonard"), a = comes(w.p, "Ada");
  isOnX(w.p, leo, LEO);
  isOnX(w.p, a, ADA);
  await sees(w, posted(ADA, "@heypocketpenny send $5 to @leo_test"), posted(ADA, "@heypocketpenny send $5 to @bo_test"));
  assert.ok(!a.me.friends.some((f) => f.chat === leo.id));
  assert.equal(w.said[0].text, w.said[1].text, "here or not, it sounds the same");
});

test("Penny connected again in the middle: one post, one payment, one answer, and the old one begins nothing more", async () => {
  const p = pretend({ open: true, apps: ["x"], most: 60 }), old = world(p), a = await ada(old), leo = comes(p, "Leo");
  isOnX(p, leo, LEO);
  const next = world(p), one = posted(ADA, "@heypocketpenny send $15 to @leo_test");
  await sees(old, one);
  await sees(next, one);
  assert.deepEqual([p.orders.map((o) => o.cents), old.said.length + next.said.length, a.me.unpaid], [[1_500], 1, undefined]);
  const off = createBot({ accounts: p.accounts, names: p.m.names, api: { ...old.api, mentions: async () => ({ posts: [posted(ADA, "@heypocketpenny send $1 to @leo_test")], people: new Map([[ADA.id, ADA.name]]) }) }, keep: p.keep, me: PENNY, on: () => false });
  await off.look();
  await tick();
  assert.equal(p.orders.length, 1);
});

test("a username that changes hands while money waits takes nothing along", async () => {
  const w = world(), a = await ada(w);
  await sees(w, posted(ADA, "@heypocketpenny send $5 to @leo_test"));
  const other = comes(w.p, "Other", { ticket: w.p.m.names.ticket({ app: "x", name: "leo_test", uid: "99" }) });
  await done(w.p, a, other);
  assert.deepEqual([other.account.balance, a.account.held.length], [0, 1]);
  const leo = comes(w.p, "Leo", { ticket: w.p.m.names.ticket({ app: "x", name: "leo_test", uid: LEO.id }) });
  await done(w.p, a, leo);
  assert.deepEqual([leo.account.balance, a.account.held.length], [500, 0]);
});

test("everybody can read it, so practice money is called that", async () => {
  const w = world();
  await ada(w);
  await sees(w, posted(ADA, "@heypocketpenny send $5 to @leo_test"));
  assert.match(w.said[0].text, /500 pennies \(\$5\) of practice money/);
});

// ---------- talking to X ----------

const KEYS = { id: "our id", secret: "our secret" };
type Call = { url: string; body: string; headers: Record<string, string> };
function server(answer: (c: Call, n: number) => { status?: number; body?: object; headers?: Record<string, string> } | "silent", pass: Pass = { key: "k1", again: "r1", until: Date.now() + 7_200_000 }) {
  const calls: Call[] = [], kept: Pass[] = [];
  let now = pass;
  const go = (async (url: string, init: RequestInit) => {
    const c = { url, body: `${init.body ?? ""}`, headers: init.headers as Record<string, string> };
    calls.push(c);
    const a = answer(c, calls.length);
    if (a === "silent") throw new TypeError("no line");
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status ?? 200, headers: a.headers });
  }) as unknown as typeof fetch;
  return { calls, kept, api: createApi({ keys: KEYS, pass: () => now, keepPass: (p) => { kept.push(p); now = p; }, go, wait: async () => {} }) };
}
const isToken = (c: Call) => c.url.endsWith("/oauth2/token");

test("an old key is changed once, and the new one is kept before it is used", async () => {
  const s: ReturnType<typeof server> = server((c) => {
    if (!isToken(c)) assert.equal(s.kept.length, 1);
    return isToken(c) ? { body: { access_token: "k2", refresh_token: "r2", expires_in: 7_200 } } : { body: { data: [{ id: "5" }], meta: { next_token: "n" }, includes: { users: [{ id: "2", username: "ada_test" }] } } };
  }, { key: "k1", again: "r1", until: Date.now() });
  const [one] = await Promise.all([s.api.mentions("1", { after: "7", most: 50 }), s.api.mentions("1", { after: "7", most: 50 })]);
  assert.deepEqual([one.posts, one.next, one.people.get("2")], [[{ id: "5" }], "n", "ada_test"]);
  assert.equal(s.calls.filter(isToken).length, 1, "two at once would lose us both");
  assert.ok(s.calls[0].body.includes("refresh_token=r1") && s.calls[0].headers.Authorization.startsWith("Basic "));
  const asked = new URL(s.calls[1].url);
  assert.deepEqual([asked.pathname, asked.searchParams.get("since_id"), asked.searchParams.get("max_results"), s.calls[1].headers.Authorization], ["/2/users/1/mentions", "7", "50", "Bearer k2"]);
});

test("a key X stopped taking is changed once, and when that is over too, somebody has to come", async () => {
  const once = server((c) => (isToken(c) ? { body: { access_token: "k2", refresh_token: "r2" } } : c.headers.Authorization === "Bearer k1" ? { status: 401 } : {}));
  assert.deepEqual((await once.api.mentions("1", { after: "7", most: 5 })).posts, []);
  const over = server(() => ({ status: 401, body: { error: "secret words" } }));
  await assert.rejects(over.api.mentions("1", { after: "7", most: 5 }), (e: Error) => e instanceof Lost && !e.message.includes("secret"));
  const away = server((c) => (isToken(c) ? { status: 503 } : {}), { key: "k1", again: "r1", until: 0 });
  await assert.rejects(away.api.mentions("1", { after: "7", most: 5 }), (e: Error) => e instanceof XSaid && !(e instanceof Lost) && e.code === 503);
});

test("a server that does not know the new names is asked by the old ones", async () => {
  const s = server((c) => (c.url.includes("post.fields") ? { status: 400 } : {}));
  await s.api.mentions("1", { after: "7", most: 5 });
  await s.api.mentions("1", { after: "7", most: 5 });
  assert.deepEqual(s.calls.map((c) => c.url.includes("tweet.fields")), [false, true, true]);
});

test("an answer goes out once: only silence is worth another try, under the same name", async () => {
  const s = server((_, n) => (n < 3 ? "silent" : {}));
  await s.api.reply("9", "Sent.", "name", ["30"]);
  assert.equal(s.calls.length, 3);
  assert.equal(new Set(s.calls.map((c) => c.headers["Idempotency-Key"])).size, 1);
  assert.deepEqual(JSON.parse(s.calls[0].body), { text: "Sent.", reply: { in_reply_to_tweet_id: "9", exclude_reply_user_ids: ["30"] } });
  const no = server(() => ({ status: 403, body: { type: "https://api.x.com/2/problems/client-forbidden", detail: "@leo_test secret" } }));
  await assert.rejects(no.api.reply("9", "Sent.", "name"), (e: Error) => e.message === "reply: 403 client-forbidden");
  assert.equal(no.calls.length, 1);
  const slow = server(() => ({ status: 429, headers: { "retry-after": "30" } }));
  await assert.rejects(slow.api.mentions("1", { after: "7", most: 5 }), (e: XSaid) => e.code === 429 && e.until! > Date.now());
});

test("a pass that cannot be used again is none", () => {
  assert.equal(passIn({ access_token: "k" }), null);
  assert.deepEqual(passIn({ access_token: "k", refresh_token: "r", expires_in: 10 }, 0), { key: "k", again: "r", until: 10_000 });
});

test("a tip needs no amount, and a plain number is pennies", async () => {
  const w = world(), a = await ada(w), leo = comes(w.p, "Leo");
  isOnX(w.p, leo, LEO);
  const now = async (text: string, more: Record<string, unknown> = {}) => { const from = w.said.length; await sees(w, posted(ADA, text, more)); assert.equal(w.said.length, from + 1, text); return w.said[from].text; };
  const got = () => leo.account.balance;
  assert.match(await now("@heypocketpenny tip @leo_test"), /^(?=.*leo_test)(?=.*\b10 pennies)/);
  assert.equal(got(), 10, "nobody picked a usual yet, so it is ten");
  w.p.m.setUsual(a, 25);
  await now("@heypocketpenny tip @leo_test for the thread");
  assert.equal(got(), 35);
  await now("@heypocketpenny send 0.02 to @leo_test");
  assert.equal(got(), 37, "with a point it is dollars, so two cents");
  await now("@heypocketpenny send 5 to @leo_test");
  await now("tip @leo_test 5 @heypocketpenny");
  assert.equal(got(), 47);
  assert.match(await now("@heypocketpenny send 200 to @leo_test"), /200 pennies \(\$2\)/, "from a dollar on it says that too");
  // under something they wrote, where X puts their name in front
  await now("@leo_test @heypocketpenny tip", { in_reply_to_user_id: LEO.id, display_text_range: [10, 29] });
  assert.equal(got(), 272);
  assert.match(await now("@heypocketpenny tip @leo_test @bo_test"), /^One person in each post/);
  assert.match(await now("@heypocketpenny pay @leo_test for lunch"), /^How much\?/);
  assert.equal(got(), 272);
  assert.match(await now("@heypocketpenny tip @bo_test"), /25 pennies/);
  assert.deepEqual([a.account.held.length, a.account.held[0].cents], [1, 25], "somebody who is not here yet gets it once they come");
});
