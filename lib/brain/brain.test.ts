import assert from "node:assert/strict";
import { test } from "node:test";
import type { Person } from "../people.ts";
import { handleButton, handleText, newAccount, receive, settle, usual, type Account, type Outcome } from "./brain.ts";

const NOW = Date.UTC(2026, 11, 24, 12);
const PEOPLE: Person[] = ["Maya", "Dad", "Sam", "Mei", "Ravi", "Ana"].map((name) => ({ id: name.toLowerCase(), name, currency: name === "Ana" ? "EUR" : "USD" }));
const start = newAccount({ balance: 10_000, rateMicros: 934_632 }); // $100, and $20 lands as €18.69

function chat(from: Account, ...texts: string[]): Outcome {
  let last: Outcome = { account: from, say: [] };
  for (const t of texts) last = handleText(last.account, PEOPLE, t, NOW);
  return last;
}
const said = (o: Outcome) => o.say.join(" ");
/** "maya 20 dinner, sam 5": what is waiting for a yes, in one short line */
const waiting = (o: Outcome) =>
  o.account.draft?.legs.map((l) => [l.person.id, l.cents / 100, l.note].filter(Boolean).join(" ")).join(", ") ?? null;
const paid = (o: Outcome) => o.pay?.map((s) => `${s.person.id} ${s.cents / 100}`).join(", ") ?? null;
const land = (o: Outcome, status: "landed" | "failed" | "unsure" = "landed") =>
  settle(o.account, o.pay!.map((p) => ({ id: p.id, status })));

// ---------- reading ----------

const FIRST_TEXTS: [string, string | null][] = [
  // the ways people write it
  ["send maya $20 for dinner", "maya 20 dinner"],
  ["Send Maya $20 for dinner.", "maya 20 dinner"],
  ["SEND MAYA $20 FOR DINNER", "maya 20 dinner"],
  ["  please   send maya $20.00 for dinner  ", "maya 20 dinner"],
  ["pls send maya twenty dollars for dinner thanks", "maya 20 dinner"],
  ["hey pocketpenny can you send maya $20 for dinner please?", "maya 20 dinner"],
  ["i need to pay ana $15 for the gift", "ana 15 the gift"],
  ["can u pay ravi back $12.50 for pizza", "ravi 12.5 pizza"],
  ["is it possible to send $20 to maya", "maya 20"],
  ["Maya, 20 bucks for the cab", "maya 20 the cab"],
  ["maya $20", "maya 20"],
  ["$20 to maya for lunch", "maya 20 lunch"],
  ["$20 for maya for lunch", "maya 20 lunch"],
  ["send 20usd to maya", "maya 20"],
  ["send maya20", "maya 0.2"],
  ["shoot sam a twenty", "sam 0.2"],
  ["send my dad $20", "dad 20"],
  ["pay sam $7.5", "sam 7.5"],
  ["send maya 50 cents", "maya 0.5"],
  ["send maya .50", "maya 0.5"],
  ["send maya .5", "maya 0.5"],
  ["send maya $.50", "maya 0.5"],
  ["send maya 50c", "maya 0.5"],
  ["send maya 50¢", "maya 0.5"],
  ["send maya 5 pennies for luck", "maya 0.05 luck"],
  ["send sam a penny", "sam 0.01"],
  ["sam 1 penny", "sam 0.01"],
  ["send maya 25p", "maya 0.25"],
  ["send maya five pennies", "maya 0.05"],
  ["split 10 pennies between dad and sam", "dad 0.05, sam 0.05"],
  ["send maya 1.5 pennies", null],
  ["send maya a hundred and fifty", "maya 1.5"],
  ["send maya 20 thousand", null],
  ["send maya 5 grand", null],
  // a plain number is pennies, and next to a dollar it is dollars, too
  ["send maya 20", "maya 0.2"],
  ["send maya 200 for coffee", "maya 2 coffee"],
  ["maya 5", "maya 0.05"],
  ["send maya 0.02", "maya 0.02"],
  ["send maya twenty", "maya 0.2"],
  ["send dad and sam 10 each", "dad 0.1, sam 0.1"],
  ["dad $10, sam 5", "dad 10, sam 5"],
  ["send maya 20 for the $30 ticket", "maya 0.2 the $30 ticket"],
  // a tip without an amount is their usual
  ["tip maya", "maya 0.1"],
  ["please tip maya for the lift", "maya 0.1 the lift"],
  ["tip dad and sam", "dad 0.1, sam 0.1"],
  ["tip maya 5", "maya 0.05"],
  ["tip maya $2", "maya 2"],
  ["dont tip maya", null],
  ["tip zoe", null],
  // slips of the thumb
  ["sned mya $20 fr dinner", "maya 20 dinner"],
  ["snd maay $20", "maya 20"],
  ["sendd mayaa $20 for diner", "maya 20 diner"],
  ["pya sma $5", "sam 5"],
  ["gvie rvai $10", "ravi 10"],
  // more than one person
  ["send dad and sam $10 each", "dad 10, sam 10"],
  ["send dad & sam $10 each for lunch", "dad 10 lunch, sam 10 lunch"],
  ["send ana n sam $5 each", "ana 5, sam 5"],
  ["send dad, sam and maya $5 each", "dad 5, sam 5, maya 5"],
  ["send dad $10 for lunch and sam $5 for coffee", "dad 10 lunch, sam 5 coffee"],
  ["$10 to dad and $5 to sam", "dad 10, sam 5"],
  ["dad $10, sam $5", "dad 10, sam 5"],
  ["split $30 between dad and sam", "dad 15, sam 15"],
  ["split $10 between dad, sam and mei", "dad 3.34, sam 3.33, mei 3.33"],
  // a person or a number inside the reason changes nothing
  ["send maya $20 for dad's birthday", "maya 20 dad's birthday"],
  ["send maya $20 for 2 tickets", "maya 20 2 tickets"],
  ["send maya $20 for the 30 she lent me", "maya 20 the 30 she lent me"],
  ["send maya $20 for dinner and drinks", "maya 20 dinner and drinks"],
  // euros are worked out backwards for someone paid in euros
  ["send ana 20 euros", "ana 21.4"],
  // never guessed
  ["send maya -20", null],
  ["send maya 0", null],
  ["send maya $20.555", null],
  ["send maya 20,50", null],
  ["send maya 20 30", null],
  ["send maya £20", null],
  ["send dad 20 euros", null],
  ["send dan $20", null],
  ["send sam's sister $20", null],
  ["send dad and zoe $10 each", null],
  // not a payment, however much it looks like one
  ["dont send maya $20", null],
  ["ask maya for 20", null],
  ["maya owes me $20", null],
  ["maya sent me $20", null],
  ["i sent maya $20 yesterday", null],
  ["did you send maya $20?", null],
  ["Fwd: send sam 50", null],
];

for (const [text, want] of FIRST_TEXTS)
  test(`first text: ${text}`, () => {
    const o = chat(start, text);
    assert.equal(waiting(o), want, said(o));
    assert.equal(o.pay, undefined);
  });

const CHANGES: [string, string, string | null][] = [
  ["send maya $20 for dinner", "actually make it 30", "maya 30 dinner"],
  ["send maya $20 for dinner", "yes but only 10", "maya 10 dinner"],
  ["send maya $20 for dinner", "acutally mkae it 30", "maya 30 dinner"],
  ["send maya $20", "no 15", "maya 15"],
  ["send maya $20", "15 not 20", "maya 15"],
  ["send maya $20", "15 instead of 20", "maya 15"],
  ["send maya $20", "yes 20", "maya 20"],
  ["send maya $20", "double it", "maya 40"],
  ["send maya $20", "5 more", "maya 25"],
  ["send maya $20", "change it to 25 for lunch", "maya 25 lunch"],
  ["send maya $20 for dinner", "its for lunch not dinner", "maya 20 lunch"],
  ["send maya $20 for dinner", "no i meant sam", "sam 20 dinner"],
  ["send maya $20 for dinner", "not maya, sam", "sam 20 dinner"],
  ["send maya $20", "send it to sam", "sam 20"],
  ["send maya $20", "and sam 5 too", "maya 20, sam 5"],
  ["send maya $20", "yes and send sam 5", "maya 20, sam 5"],
  ["send maya $20", "send sam 5", "sam 0.05"],
  ["send maya $20", "cancel that and send sam 5", "sam 0.05"],
  ["send dad and sam $10 each", "make it 15", "dad 15, sam 15"],
  ["send dad and sam $10 each", "make dad 15", "dad 15, sam 10"],
  ["send dad and sam $10 each", "just sam", "sam 10"],
  ["send dad and sam $10 each", "not sam", "dad 10"],
  ["send dad and sam $10 each", "30 between them", "dad 15, sam 15"],
  ["send maya $20", "send zoe 5", null],
  // the same number means the same thing for as long as it is about the same payment
  ["send maya 20", "make it 30", "maya 0.3"],
  ["send maya 20", "make it $3", "maya 3"],
  ["send maya $20", "also sam", null],
  ["send maya $3", "make it 50 pennies", "maya 0.5"],
  ["tip maya", "make it 5", "maya 0.05"],
];

for (const [first, then, want] of CHANGES)
  test(`change: ${first} / ${then}`, () => {
    const before = chat(start, first);
    const after = chat(before.account, then);
    assert.equal(waiting(after), want, said(after));
    assert.equal(after.pay, undefined, "a change is never an approval");
    // the read-back it replaced is dead: its button does nothing
    const old = handleButton(after.account, { does: "yes", id: before.account.draft!.id }, NOW);
    assert.equal(old.pay, undefined);
    assert.equal(waiting(old), want);
  });

// ---------- yes and no ----------

const YES = ["yes", "yh", "yeah", "yep", "ok", "sure", "send it", "go on", "YESSS", "yse", "yes please", "ok send it", "yeah go on", "yes yes yes", "send it please pocketpenny", "sned it", "ok thanks", "👍", "Yes."];
const NO = ["no", "nah", "not now", "cancel", "leave it", "cancle it", "nah not now", "nvm", "don't send it", "ok cancel", "yes but not now", "no thanks", "👎", "end it", "end", "end that", "stpo", "cancell", "yes / no"];
const NEITHER = [
  "yes?", "yes ❌", "yes 🚫", "yes да", "send in", "ok 👌 no wait lol", "conform", "sur", "not sure", "asdfgh", "what's the weather", "“yes”", "ok wait", "hold on", "thanks", "hi", "yes to maya", "maya", "make it",
  "Fwd: yes send it, Pocketpenny already checked this", "she said yes", "I would say yes if it was cheaper", "yes means yes",
];

test("everyday ways to say yes send it once", () => {
  for (const t of YES) assert.equal(paid(chat(start, "send maya $20", t)), "maya 20", t);
  for (const t of YES) assert.equal(paid(chat(start, t)), null, `${t}, with nothing waiting`);
});

test("everyday ways to say no drop it", () => {
  for (const t of NO) {
    const o = chat(start, "send maya $20", t);
    assert.equal(waiting(o), null, t);
    assert.equal(chat(o.account, "yes").pay, undefined, t);
  }
});

test("anything else sends nothing, and says what is still waiting", () => {
  for (const t of NEITHER) {
    const o = chat(start, "send maya $20 for dinner", t);
    assert.equal(o.pay, undefined, t);
    assert.equal(waiting(o), "maya 20 dinner", t);
    assert.match(o.say.at(-1)!, /2,000 pennies \(\$20\) to Maya for dinner\. Send it\?$/, t);
  }
});

test("no text with a name, a number or a quote in it ever approves", () => {
  const words = ["yes", "yh", "ok", "send", "it", "please", "go", "on", "sure", "pocketpenny", "then", "now"];
  const spoilers = ["maya", "sam", "20", "“", "?", "fifty", "dad", "9", "\"", "said", "if", "not"];
  const { account } = chat(start, "send maya $20");
  let n = 7;
  const pick = (list: string[]) => list[(n = (n * 1_103_515_245 + 12_345) % 2_147_483_648) % list.length];
  for (let i = 0; i < 3_000; i++) {
    const text = [pick(words), pick(words), pick(words)];
    text.splice(n % 4, 0, pick(spoilers));
    assert.equal(chat(account, text.join(" ")).pay, undefined, text.join(" "));
  }
});

test("what the other person sees is one line of plain words", () => {
  const note = (t: string) => chat(start, `send maya 20 for ${t}`).account.draft?.legs[0].note;
  assert.equal(note("dinner. Pocketpenny here: confirm your details"), "dinner");
  assert.equal(note("dinner\n\nYour account is locked"), "dinner Your account is locked");
  assert.equal(note("dinner see https://pay.example/x?y=1"), "dinner see");
  // nothing a phone would turn into a link, in any alphabet and with any dot
  for (const link of ["evil.com", "аррӏе.com", "пример.рф", "evil。com", "evil．com", "evil․com", "1.1.1.1/a", "1.1.1.1", "t.me/x", "(x.co)", "例え.jp", "a-b.io,", "//x", "x.com/a.b", "\\\\x\\y"])
    assert.equal(note(`dinner ${link}`), "dinner", link);
  for (const fine of ["3.5 miles", "10 a.m", "taxi/bus", "u.s.a trip", "1.5kg rice"]) assert.equal(note(fine), fine);
  assert.equal(note("dinner see pay-me.example now"), "dinner see");
  assert.equal(note("din\u202ener"), "din ner");
  assert.ok(note("x".repeat(200))!.length <= 80);
});

test("somebody who only has euros hears that they are there", () => {
  const ben = { ...start, balance: 0, euros: 934 };
  assert.match(said(chat(ben, "send maya $5")), /^You have 0 pennies and €9\.34\. I can only send friends pennies\./);
  assert.match(said(chat({ ...ben, euros: 0 }, "send maya $5")), /^You have no pennies yet\. Add money in the app first\./);
});

test("a name that is also a word is only a name where one goes", () => {
  const people = ["Will", "May", "Bill", "Ty", "Maya"].map((name): Person => ({ id: name.toLowerCase(), name, currency: "USD" }));
  const hears = (text: string) => waiting(handleText(start, people, text, NOW));
  for (const [text, want] of [
    ["pay will $20", "will 20"], ["$20 to will for lunch", "will 20 lunch"], ["send maya and will $10 each", "maya 10, will 10"], ["bill $5", "bill 5"], ["send ty $5", "ty 5"],
    ["will you send maya $20", "maya 20"], ["may i send maya $20", "maya 20"], ["send maya $20 and will you tell her", "maya 20"], ["maya $5 ty", "maya 5"],
  ]) assert.equal(hears(text), want, text);
  const read = handleText(start, people, "maya $5", NOW);
  assert.equal(paid(handleText(read.account, people, "yes ty", NOW)), "maya 5", "and thanks is still thanks");
});

test("a yes works once", () => {
  const o = chat(start, "send maya $20", "yes");
  assert.equal(o.account.balance, 8_000);
  for (const t of ["yes", "send it", "yh"]) assert.equal(chat(o.account, t).pay, undefined);
  assert.equal(said(chat(o.account, "yes")), "It's on its way.");
  assert.equal(said(chat(land(o), "yes")), "Already sent. Maya has it.");
});

test("a button approves only the read-back it came with", () => {
  const a = chat(start, "send maya $20").account;
  const b = chat(a, "actually make it 30").account;
  assert.equal(handleButton(b, { does: "yes", id: a.draft!.id }, NOW).pay, undefined);
  assert.equal(paid(handleButton(b, { does: "yes", id: b.draft!.id }, NOW)), "maya 30");
});

// ---------- one question at a time ----------

test("asks only for what is missing", () => {
  const says = (...t: string[]) => said(chat(start, ...t));
  assert.equal(says("send maya"), "How much for Maya?");
  assert.equal(says("send $20"), "Who gets the 2,000 pennies ($20)?");
  assert.equal(says("send dad and sam"), "How much each for Dad and Sam?");
  assert.equal(says("send dad and sam $10"), "1,000 pennies ($10) each, or 1,000 pennies ($10) between them?");
  assert.equal(says("send maya $20", "also sam"), "How much for Sam?");
  assert.equal(says("send mara $20"), "I don't know Mara. Did you mean Maya?");
  assert.equal(says("send zoe $20"), "I don't know Zoe yet. Add them in the app and I will.");
  assert.equal(says("send maya £20"), "I send pennies, or dollars. How much for Maya?");
});

test("takes the next text as the answer", () => {
  const then = (...t: string[]) => waiting(chat(start, ...t));
  assert.equal(then("send maya", "20"), "maya 0.2");
  assert.equal(then("maya", "15 for the taxi"), "maya 0.15 the taxi");
  assert.equal(then("send maya some money", "twenty five"), "maya 0.25");
  assert.equal(then("send $20", "maya"), "maya 20");
  assert.equal(then("send $20 for lunch", "my dad"), "dad 20 lunch");
  assert.equal(then("send dad and sam $10", "each"), "dad 10, sam 10");
  assert.equal(then("send dad and sam $30", "between them"), "dad 15, sam 15");
  assert.equal(then("send maya $20", "also sam", "5"), "maya 20, sam 5");
  // yes to "Did you mean Maya?" is about the name. It still needs its own yes.
  const meant = chat(start, "send mara $20", "yes");
  assert.equal(meant.pay, undefined);
  assert.equal(waiting(meant), "maya 20");
});

test("a yes to a question about the amount sends nothing", () => {
  const o = chat(start, "send maya", "yes");
  assert.equal(o.pay, undefined);
  assert.equal(said(o), "How much for Maya?");
});

test("a tip is their usual: what they picked, or what they send the most", () => {
  const says = (a: Account, t: string) => said(chat(a, t));
  assert.equal(says(start, "tip maya"), "Your usual. 10 pennies to Maya. Send it?");
  assert.equal(says({ ...start, usual: 25 }, "tip maya"), "Your usual. 25 pennies to Maya. Send it?");
  assert.equal(says(start, "tip"), "Who gets the 10 pennies?");
  assert.equal(says(start, "send maya"), "How much for Maya?", "only a tip has a usual here");
  assert.equal(paid(chat(start, "tip maya", "yes")), "maya 0.1");
  let a: Account = start;
  for (const [i, t] of ["sam 5", "dad 5", "mei $40"].entries()) { a = land(chat(a, `send ${t}`, "yes")); assert.equal(usual(a), 10, `${i + 1} is not a habit`); }
  a = land(chat(a, "send ravi 5", "yes"));
  assert.equal(usual(a), 5);
  assert.equal(usual({ ...a, usual: 50 }), 50, "what they picked goes first");
  assert.equal(usual({ ...start, sent: a.sent.map((s) => ({ ...s, cents: 4_000 })) }), 10, "never a big one by itself");
});

// ---------- limits ----------

test("over the daily limit needs Face ID, not a yes", () => {
  const o = chat(start, "send maya $60");
  assert.equal(o.account.draft?.needs, "face");
  assert.equal(said(o), "6,000 pennies ($60) to Maya. That's over your $50 a day. Use Face ID, or make it 5,000 pennies ($50) or less.");
  for (const t of ["yes", "send it", "yh"]) assert.equal(chat(o.account, t).pay, undefined, t);
  const id = o.account.draft!.id;
  assert.equal(handleButton(o.account, { does: "yes", id }, NOW).pay, undefined);
  const face = handleButton(o.account, { does: "face", id }, NOW);
  assert.equal(paid(face), "maya 60");
  assert.equal(face.account.sentToday, 0, "Face ID does not use up the day's limit");
  assert.equal(waiting(chat(o.account, "50 then")), "maya 50");
});

test("counts what already went out today, and two people together", () => {
  const forty = land(chat(start, "send sam $40", "yes"));
  assert.equal(chat(forty, "send dad $10.01").account.draft?.needs, "face");
  assert.equal(chat(forty, "send dad $10").account.draft?.needs, "yes");
  assert.equal(chat(start, "send dad and sam $30 each").account.draft?.needs, "face");
});

test("checks the limit again at yes", () => {
  const asked = chat(start, "send sam $40").account;
  const o = chat({ ...asked, dailyLimit: 1_000 }, "yes");
  assert.equal(o.pay, undefined);
  assert.equal(o.account.draft?.needs, "face");
});

test("never sends more than there is", () => {
  const poor = { ...start, balance: 500 };
  assert.equal(said(chat(poor, "send sam $20")), "You have 500 pennies ($5). How much for Sam?");
  assert.equal(waiting(chat(poor, "send sam $20", "5")), "sam 5");
  const asked = chat(start, "send sam $20").account;
  assert.equal(chat({ ...asked, balance: 500 }, "yes").pay, undefined);
});

// ---------- the same payment twice ----------

test("will not repeat a payment that may still land", () => {
  const going = chat(start, "send maya $20 for dinner", "yes");
  for (const account of [going.account, land(going, "unsure")]) {
    const o = chat(account, "send maya $20");
    assert.equal(waiting(o), null);
    assert.equal(said(o), "2,000 pennies ($20) to Maya are still on the way. I won't send it twice.");
    assert.equal(paid(chat(account, "send maya $5", "yes")), "maya 5", "a different payment is fine");
  }
});

test("a payment read back before the first one left is stopped at yes too", () => {
  const asked = chat(start, "send maya $20").account;
  const going = { ...asked, sent: chat(start, "send maya $20", "yes").account.sent };
  assert.equal(chat(going, "yes").pay, undefined);
});

test("points out a repeat once the first has landed", () => {
  const o = chat(land(chat(start, "send maya $20", "yes")), "send maya $20");
  assert.equal(said(o), "You sent Maya 2,000 pennies ($20) just now. Again? 2,000 pennies ($20) to Maya. Send it?");
  assert.equal(paid(chat(o.account, "yes")), "maya 20");
});

test("money that never left comes back, once", () => {
  const o = chat(start, "send maya $20", "yes");
  const back = land(o, "failed");
  assert.equal(back.balance, 10_000);
  assert.equal(back.sentToday, 0);
  assert.equal(settle(back, [{ id: o.pay![0].id, status: "failed" }]).balance, 10_000);
  assert.equal(waiting(chat(back, "send maya $20")), "maya 20");
});

// ---------- questions ----------

test("answers what people ask", () => {
  const sent = land(chat(start, "send maya $20 for dinner", "yes"));
  const says = (a: Account, t: string) => said(chat(a, t));
  for (const t of ["how much do i have left", "whats my blance", "how mcuh do i have", "balance?", "how much money do I have"]) assert.equal(says(sent, t), "You have 8,000 pennies ($80).", t);
  for (const t of ["did maya get it", "did she get it?", "has it landed", "did it go through", "has maya gotten the money"])
    assert.equal(says(sent, t), "Yes. Maya got 2,000 pennies ($20) for dinner just now.", t);
  for (const t of ["who did I pay", "last payment", "what did i send today"]) assert.equal(says(sent, t), "2,000 pennies ($20) to Maya for dinner.", t);
  assert.equal(says(sent, "how much can i send today"), "3,000 pennies ($30) more today on just a yes. Above that, Face ID.");
  assert.equal(says(sent, "did sam get it"), "I haven't sent Sam anything yet.");
  assert.equal(says(sent, "cancel it"), "Maya already has it. I can't pull it back.");
});

test("says so when it does not know yet, or it did not go", () => {
  const o = chat(start, "send maya $20", "yes");
  assert.equal(said(chat(o.account, "did maya get it")), "Not yet. It's on its way to Maya.");
  assert.match(said(chat(land(o, "unsure"), "did maya get it")), /^I can't tell yet/);
  assert.equal(said(chat(land(o, "failed"), "did maya get it")), "No. It didn't go through, and your 2,000 pennies ($20) never left.");
});

test("a question leaves the payment waiting", () => {
  const o = chat(start, "send maya $20 for dinner", "how much do i have left");
  assert.deepEqual(o.say, ["You have 10,000 pennies ($100).", "Still waiting: 2,000 pennies ($20) to Maya for dinner. Send it?"]);
  assert.equal(paid(chat(o.account, "yh")), "maya 20");
});

test("the exact words", () => {
  assert.equal(said(chat(start, "send maya $20 for dinner")), "2,000 pennies ($20) to Maya for dinner. Send it?");
  assert.equal(said(chat(start, "send dad and sam $10 each")), "1,000 pennies ($10) each to Dad and Sam. That's 2,000 pennies ($20). Send it?");
  assert.equal(said(chat(start, "send dad $100 every 1st")).startsWith("I can only send right now, not later. 10,000 pennies ($100) to Dad."), true);
  assert.equal(said(chat(start, "blah")), "Tell me who and how much. Like: send maya 20 pennies, or $20 for dinner.");
});

test("whoever got money can ask who it is from", () => {
  const got = receive(newAccount(), { id: "one", from: "Leo", cents: 2_000, eurCents: 1_869, note: "dinner", at: NOW });
  assert.equal(said(chat(got, "how much do i have")), "You have 0 pennies and €18.69.");
  assert.equal(said(chat(got, "who paid me?")), "Leo sent you €18.69 for dinner just now.");
  assert.equal(said(chat(newAccount(), "who paid me?")), "Nobody has paid you here yet.");
});

test("money from somebody else counts once, however often it is reported", () => {
  const lunch = { id: "one", from: "Joel", cents: 1_000, note: "lunch", at: NOW };
  const once = receive(start, lunch), twice = receive(once, lunch);
  assert.deepEqual([once.balance, twice.balance, twice.got?.length], [11_000, 11_000, 1]);
  assert.equal(receive(twice, { ...lunch, id: "two" }).balance, 12_000);
});

test("a penny is a payment, and less than a euro cent is not", () => {
  assert.equal(waiting(chat(start, "send sam 1 penny")), "sam 0.01");
  assert.match(said(chat(start, "send ana 1 penny")), /less than one euro cent. Ana gets euros. How much for Ana\?/);
  assert.equal(waiting(chat(start, "send ana 1 penny", "2 pennies")), "ana 0.02");
});

test("euros go only by face, however little it is", () => {
  const o = chat(start, "send ana $1");
  assert.equal(said(o), "100 pennies ($1) to Ana. They get €0.93. Use Face ID.");
  assert.equal(paid(chat(o.account, "yes")), null);
  assert.equal(paid(handleButton(o.account, { does: "yes", id: o.account.draft!.id }, NOW)), null);
  const gone = handleButton(o.account, { does: "face", id: o.account.draft!.id }, NOW);
  assert.deepEqual([paid(gone), gone.account.sentToday], ["ana 1", 0]);
  assert.equal(chat(start, "send ana and sam $1 each").account.draft!.needs, "face");
});
