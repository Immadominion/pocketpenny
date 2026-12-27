// Logging in with an account somewhere else, on any device, and what the passkey is still needed for.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { FaceAnswer } from "../pay/send.ts";
import { handlesOf, type Member, type Proved } from "./accounts.ts";
import { LOST_DAYS } from "./members.ts";
import { comes, done, HERE, last, phone, pretend, refused, rich, says, tick, two, yes, type P } from "./pretend.ts";
import { SHOWN_FOR } from "./usernames.ts";

const LEO: Proved = { app: "x", name: "leo_test", uid: "900" }, DAY = 86_400_000;
const open = () => pretend({ open: true, apps: ["x", "github", "email"], most: 20 });
const leo = (p: P, ph = phone("leo's own")) => comes(p, "Leo", { ticket: p.m.names.ticket(LEO), ph });
/** Another device: they signed in to an app there, and that is all we know. */
const elsewhere = (p: P, by: Proved) => { const s = p.m.names.logIn(by); return s && { s, word: p.m.letIn(s) }; };
const unlocks = (p: P, s: Member, word: string, ph: ReturnType<typeof phone>) => p.m.unlock(s, word, ph.credentialId, HERE, ph.signs(p.m.ask()));
const logins = (s: Member) => s.me.logins!.map((l) => `${l.app} ${l.name}`);
const later = (t: TestContext, ms: number) => t.mock.timers.setTime(Date.now() + ms);
const by = (ph: ReturnType<typeof phone>) => ({ signature: ph.publicKey }) as FaceAnswer;

test("nobody has an account they could not get back into", () => {
  const p = pretend(), code = p.m.first();
  assert.throws(() => p.m.comeIn({ code, name: "Ada", credentialId: "k", publicKey: phone("k").publicKey, slip: "", origin: HERE, answer: by(phone("k")) }), refused(/Log in first/));
  // an app that does not say who somebody is for good is no way in
  assert.throws(() => comes(p, "Ada", { code, ticket: p.m.names.ticket({ app: "x", name: "ada_test" }) }), refused(/Log in first/));
  // and neither is a link of our bot's: whoever it is passed on to would be them
  assert.throws(() => comes(p, "Ada", { code, ticket: p.m.names.links.make({ app: "telegram", name: "ada_test", uid: "1" }) }), refused(/Log in first/));
  assert.equal(p.m.guest({ link: p.m.names.links.make(LEO) }).login, undefined);
  assert.deepEqual(p.m.guest({ ticket: p.m.names.ticket(LEO) }).login, { app: "x", name: "leo_test" });
  assert.deepEqual(logins(comes(p, "Ada", { code, ticket: p.m.names.ticket(LEO) })), ["x leo_test"]);
});

test("the same login opens the same account on another device, for looking only until the passkey is shown there", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const p = open(), mine = phone("leo's own"), s = leo(p, mine), first = p.m.letIn(s, mine.credentialId), { s: same, word } = elsewhere(p, LEO)!;
  assert.equal(same, s);
  assert.equal(p.m.byKey(word), s);
  assert.deepEqual([p.m.unlocked(s, first), p.m.unlocked(s, word), p.m.unlocked(s), p.m.unlocked(s, "made up")], [true, false, false, false]);
  // somebody else's passkey, one of theirs with a wrong answer, and an answer used before
  const eve = phone("eve's"), other = comes(p, "Eve", { ph: eve }), q = p.m.ask(), answer = mine.signs(q);
  assert.throws(() => unlocks(p, s, word, eve), refused(/another account/));
  assert.throws(() => p.m.unlock(s, word, mine.credentialId, HERE, eve.signs(p.m.ask())));
  assert.throws(() => p.m.unlock(s, word, mine.credentialId, HERE, mine.signs(p.m.ask(), { origin: "https://evil.test" })));
  assert.equal(p.m.unlocked(s, word), false);
  p.m.unlock(s, word, mine.credentialId, HERE, answer);
  assert.equal(p.m.unlocked(s, word), true);
  const third = p.m.letIn(s);
  assert.throws(() => p.m.unlock(s, third, mine.credentialId, HERE, answer), "the same answer twice");
  // a word of one account opens nothing on another
  assert.equal(p.m.unlocked(other, word), false);
  // what lets something new in takes one that was shown just now
  assert.equal(p.m.unlocked(s, word, 10 * 60_000), true);
  later(t, 11 * 60_000);
  assert.deepEqual([p.m.unlocked(s, word, 10 * 60_000), p.m.unlocked(s, word)], [false, true]);
  // using the page keeps it, and does not make it newer than it is
  later(t, 2 * DAY);
  p.m.byKey(word);
  assert.deepEqual([p.m.unlocked(s, word), p.m.unlocked(s, word, DAY)], [true, false]);
  const here = p.m.signOut(s, word, true);
  assert.deepEqual([p.m.byKey(here), p.m.unlocked(s, here), p.m.byKey(word), p.m.byKey(first), logins(s)], [s, true, undefined, undefined, ["x leo_test"]], "this one stays, under a new word, so somebody is left to hear what the others try");
});

test("it goes by who the app says they are, never by the username", () => {
  const p = open(), s = leo(p);
  assert.equal(p.m.names.logIn({ ...LEO, uid: "901" }), undefined, "somebody else has that name now");
  assert.equal(p.m.names.logIn({ app: "github", name: "leo_test", uid: "900" }), undefined, "the same number in another app");
  assert.equal(p.m.names.logIn({ app: "x", name: "leo_test" }), undefined, "nobody said who");
  assert.deepEqual(logins(s), ["x leo_test"]);
  // a new name over there is the same person
  assert.equal(p.m.names.logIn({ ...LEO, name: "leo_new" }), s);
  assert.deepEqual([logins(s), handlesOf(s).map((h) => h.name)], [["x leo_new"], ["leo_new"]]);
});

test("an address opens an account by itself, unless Google says it is another person's now", () => {
  const p = open(), mail = (uid?: string): Proved => ({ app: "email", name: "leo@example.com", ...(uid ? { uid } : {}) });
  const s = comes(p, "Leo", { ticket: p.m.names.ticket(mail()) });
  assert.equal(p.m.names.logIn(mail("g1")), s, "a code first, then Google");
  assert.throws(() => p.m.names.logIn(mail()), refused(/Google for that address/), "at work the next person gets that address, and their code");
  p.m.names.take(s, mail(), true);
  assert.throws(() => p.m.names.logIn(mail()), refused(/Google for that address/), "not even once they showed it by a code themselves");
  assert.equal(p.m.names.logIn(mail("g2")), undefined);
  assert.equal(p.m.names.logIn({ app: "email", name: "leo.new@example.com", uid: "g1" }), s, "Google calls them the same, with another address");
  assert.equal(p.m.names.logIn(mail()), undefined, "the old one is not theirs anymore");
  const gmail = (uid?: string): Proved => ({ app: "email", name: "ada@gmail.com", ...(uid ? { uid } : {}) }), ada = comes(p, "Ada", { ticket: p.m.names.ticket(gmail("g7")) });
  assert.equal(p.m.names.logIn(gmail()), ada, "that one never goes to anybody else");
});

test("one login opens one account, and connecting more gives more ways in", () => {
  const p = open(), s = leo(p), eve = comes(p, "Eve"), git: Proved = { app: "github", name: "leo-test", uid: "13" };
  assert.throws(() => comes(p, "Zoe", { ticket: p.m.names.ticket(LEO) }), refused(/has an account already/));
  p.m.names.redeem(eve, p.m.names.ticket(LEO), true);
  assert.match(last(eve), /is on another account already/);
  assert.equal(p.m.names.logIn(LEO), s);
  p.m.names.redeem(s, p.m.names.ticket(git), true);
  assert.equal(last(s), "@leo-test on GitHub is yours here now. Anyone can pay you by it, and you can log in with it.");
  assert.equal(p.m.names.logIn(git), s);
  // from a link, or from before they were in, it is only a username
  p.m.names.redeem(eve, p.m.names.ticket({ app: "github", name: "eve-test", uid: "14" }));
  p.m.names.redeemLink(eve, p.m.names.links.make({ app: "telegram", name: "eve_test", uid: "15" }));
  assert.deepEqual([p.m.names.logIn({ app: "github", name: "eve-test", uid: "14" }), p.m.names.logIn({ app: "telegram", name: "eve_test", uid: "15" })], [undefined, undefined]);
  p.m.names.leave(s, LEO);
  assert.equal(p.m.names.logIn(LEO), undefined, "taken off, it opens nothing");
  assert.throws(() => p.m.names.leave(s, git), refused(/That's how you log in/));
  assert.equal(p.m.names.logIn(git), s);
});

test("a month later nobody is paid by the username until they log in, and logging in never stops working", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const p = open(), s = leo(p), maya = await rich(p, "Maya");
  later(t, SHOWN_FOR + 1);
  assert.equal(await p.m.names.whose(LEO), undefined);
  assert.deepEqual([handlesOf(s).length, logins(s)], [0, ["x leo_test"]]);
  assert.equal(p.m.names.logIn(LEO), s);
  assert.equal(await p.m.names.whose(LEO), s);
  // what waited for it meanwhile lands, and it takes no passkey to be paid
  await p.m.pay(maya, LEO, 500);
  yes(p, maya);
  await done(p, maya, s);
  assert.equal(s.account.balance, 500);
});

test("a second key: one of theirs lets it in, and then it does all the first one does", async () => {
  const p = open(), mine = phone("leo's own"), s = leo(p, mine), more = phone("the computer"), eve = phone("eve's");
  comes(p, "Eve", { ph: eve });
  await tick();
  const { prove, credentialId } = (await p.m.addKey(s, more.credentialId, more.publicKey))!;
  assert.deepEqual([prove, credentialId], [`key ${more.publicKey}`, mine.credentialId]);
  await assert.rejects(p.m.addKey(s, more.credentialId, more.publicKey, by(eve)), "only a key that is on it already can say so");
  await assert.rejects(p.m.addKey(s, more.credentialId, more.publicKey, by(mine)), "and it is asked anew each time");
  await p.m.addKey(s, more.credentialId, more.publicKey);
  await assert.rejects(p.m.addKey(s, "another", eve.publicKey, by(mine)), "what was approved is this one key");
  assert.equal(s.me.keys, undefined);
  await p.m.addKey(s, more.credentialId, more.publicKey);
  await p.m.addKey(s, more.credentialId, more.publicKey, by(mine));
  assert.deepEqual(s.me.keys!.map((k) => [k.credentialId, k.rule]), [["the computer", 2]]);
  await assert.rejects(p.m.addKey(s, eve.credentialId, eve.publicKey), "somebody else's stays theirs");
  // it opens the account, and what is approved in that browser is for that key
  assert.equal(await p.m.signIn(more.credentialId, HERE, more.signs(p.m.ask())), s);
  const { word } = elsewhere(p, LEO)!;
  assert.equal(p.m.keyIn(s, word).credentialId, mine.credentialId);
  unlocks(p, s, word, more);
  const key = p.m.keyIn(s, word);
  assert.deepEqual([key.credentialId, key.rule], [more.credentialId, 2]);
  assert.equal((await p.m.setLimit(s, 1_000, undefined, key))!.credentialId, more.credentialId);
  await p.m.setLimit(s, 1_000, by(more), key);
  assert.equal(s.account.dailyLimit, 1_000);
  assert.throws(() => comes(p, "Zoe", { ph: more }), "and nobody opens another account with it");
});

test("a key that did not get there is not written down", async () => {
  const p = pretend({ open: true, house: { ruleOn: async () => undefined } }), mine = phone("m"), s = comes(p, "Ada", { ph: mine }), more = phone("c");
  await tick();
  await p.m.addKey(s, more.credentialId, more.publicKey);
  await assert.rejects(p.m.addKey(s, more.credentialId, more.publicKey, by(mine)), refused(/didn't go through/));
  assert.equal(s.me.keys, undefined);
  const q = pretend({ open: true, house: { keyFor: async () => null } }), z = comes(q, "Zoe");
  await tick();
  await assert.rejects(q.m.addKey(z, more.credentialId, more.publicKey), refused(/daily limit first/));
});

test("every key is lost: after three days a login is enough for what a yes can do, and everybody who can get in hears of it first", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const p = open(), mine = phone("leo's own"), s = leo(p, mine), { word } = elsewhere(p, LEO)!, told: string[] = [];
  p.accounts.whenNews((who, n) => { if (who === s) told.push(n.title); });
  p.m.lose(s);
  p.m.lose(s);
  assert.deepEqual([told, p.m.view(s).me.lost], [["Did you lose your key?"], Date.now() + LOST_DAYS * DAY]);
  assert.match(last(s), /In 3 days a login is enough to send up to \$50 a day\. If that wasn't you, stop it\./);
  assert.equal(p.m.mayPay(s, word), false);
  later(t, LOST_DAYS * DAY - 1);
  assert.equal(p.m.mayPay(s, word), false);
  later(t, 1);
  assert.equal(p.m.mayPay(s, word), true);
  assert.equal(p.m.mayPay(s, "made up"), false);
  assert.equal(p.m.unlocked(s, word), false, "a yes and nothing more: it is not the key");
  // the key turns up, so nothing goes without it again
  assert.ok(unlocks(p, s, p.m.letIn(s), mine) === undefined);
  assert.deepEqual([p.m.mayPay(s, word), p.m.view(s).me.lost], [false, undefined]);
});

test("whoever still has a key stops it, by using it or by saying so", async () => {
  const p = open(), mine = phone("leo's own"), s = leo(p, mine);
  p.m.lose(s);
  await p.m.signIn(mine.credentialId, HERE, mine.signs(p.m.ask()));
  assert.equal(s.me.lost, undefined);
  p.m.lose(s);
  p.m.found(s);
  assert.equal(s.me.lost, undefined);
  p.m.lose(s);
  p.m.found(s);
  assert.throws(() => p.m.lose(s), "not over and over");
  const zoe = comes(p, "Zoe");
  p.accounts.limit(zoe, 0);
  assert.throws(() => p.m.lose(zoe), refused(/limit is \$0/), "where a yes can send nothing, a login never can");
});

test("using a key says that it isn't lost, whatever it was used for", async () => {
  const p = open(), mine = phone("leo's own"), more = phone("another"), s = leo(p, mine), word = p.m.letIn(s, mine.credentialId);
  await tick();
  s.me.lost = { until: 1 };
  assert.equal(p.m.mayPay(s, elsewhere(p, LEO)!.word), true);
  await p.m.setLimit(s, 2_000);
  await p.m.setLimit(s, 2_000, by(mine));
  assert.equal(s.me.lost, undefined);
  s.me.lost = { until: 1 };
  await p.m.addKey(s, more.credentialId, more.publicKey);
  assert.ok(s.me.lost, "asking is not showing");
  await p.m.addKey(s, more.credentialId, more.publicKey, by(mine));
  assert.equal(s.me.lost, undefined);
  s.me.lost = { until: 1 };
  p.m.signOut(s, word, true);
  assert.equal(s.me.lost, undefined);
});

test("a payment that a key approved says so too, and one on a yes does not", async () => {
  const p = pretend(), { ada } = await two(p);
  ada.me.lost = { until: 1 };
  await says(p, ada, "send benji $5");
  yes(p, ada);
  await done(p, ada);
  assert.ok(ada.me.lost);
  await says(p, ada, "send benji $60");
  const { id } = p.accounts.view(ada).waiting!;
  await p.accounts.faceAsk(ada, id);
  p.accounts.faceSend(ada, id, [by(phone("ada's"))]);
  await done(p, ada);
  assert.equal(ada.me.lost, undefined);
});

test("a login alone cannot keep the others from hearing it, or from stopping it", () => {
  const p = open(), mine = phone("leo's own"), s = leo(p, mine), home = p.m.letIn(s, mine.credentialId), { word } = elsewhere(p, LEO)!, now = Date.now();
  // each browser has its own place in the news
  assert.ok(p.m.heard(s, home) > 0);
  p.m.heard(s, word, now + 50);
  assert.ok(p.m.heard(s, home) <= now, "the others still have to hear it");
  assert.equal(p.m.heard(s, word), now + 50);
  assert.equal(p.m.heard(s, "made up"), 0);
  // and a little to ask for a minute, on top of which the key still works in the next browser
  assert.deepEqual([...Array(16)].map(() => p.m.looks(s.id)).lastIndexOf(false), 14);
  for (let i = 0; i < 12; i++) assert.throws(() => p.m.unlock(s, word, mine.credentialId, HERE, by(mine)));
  assert.throws(() => unlocks(p, s, word, mine), "too many in this one");
  const third = p.m.letIn(s);
  for (let i = 0; i < 40; i++) try { p.accounts.hear(s); } catch {}
  unlocks(p, s, third, mine);
  assert.equal(p.m.unlocked(s, third), true);
});
