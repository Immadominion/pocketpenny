// What a post on X means. It is the order and the yes in one, so anything that is not plain pays nobody.
import assert from "node:assert/strict";
import { test } from "node:test";
import { postIn, readPost, type Post } from "./order.ts";

const US = { id: "1", name: "heypocketpenny" }, ADA = { id: "2", name: "ada_test" }, LEO = { id: "3", name: "Leo_Test" }, BO = { id: "4", name: "bo_test" };
const post = (text: string, more: Partial<Post> = {}): Post => ({ id: "100", was: ["100"], by: ADA, at: 0, text, tails: [], named: [US, LEO, BO], ...more });
const reads = (text: string, more?: Partial<Post>) => readPost(post(text, more), US);
const pays = (cents: number, note?: string, to = LEO) => ({ order: { to, cents, ...(note ? { note } : {}) } });
/** No amount: what they usually tip, which only their account knows. */
const tips = (note?: string, to = LEO) => ({ order: { to, ...(note ? { note } : {}) } });

test("one person and one amount, said the ways people say it", () => {
  for (const [text, cents, note] of [
    ["@heypocketpenny send $5 to @leo_test", 500], ["@HeyPocketPenny Send @Leo_Test $5", 500], ["@heypocketpenny pay @leo_test 5 dollars", 500],
    ["@heypocketpenny, please send $5.50 to @leo_test!", 550], ["@heypocketpenny tip @leo_test 5 pennies", 5], ["@heypocketpenny give @leo_test 50 cents please", 50],
    ["@heypocketpenny send a dollar to @leo_test", 100], ["@heypocketpenny hey, send @leo_test a penny 🎉", 1], ["@heypocketpenny send $5 @leo_test", 500],
    ["@heypocketpenny\nsend $5 to @leo_test", 500], ["@heypocketpenny send 12 bucks to @leo_test.", 1_200], ["@heypocketpenny send $5.5 to @leo_test thanks", 550],
    ["@heypocketpenny send $5 to @leo_test for lunch", 500, "lunch"], ["@heypocketpenny send @leo_test $5 for the good pizza 🍕", 500, "the good pizza 🍕"],
    ["@heypocketpenny send @leo_test $5 for 🍕", 500, "🍕"], ["@heypocketpenny send $5 to @leo_test for salt &amp; pepper, thanks", 500, "salt & pepper"], ["@heypocketpenny send $5 to @leo_test for lunch.", 500, "lunch"],
  ] as [string, number, string?][]) assert.deepEqual(reads(text), pays(cents, note), text);
});

test("a plain number is pennies, and with a point in it it is dollars", () => {
  for (const [text, cents] of [
    ["send 5 to @leo_test", 5], ["send @leo_test 5", 5], ["tip @leo_test 200", 200], ["send 20p to @leo_test", 20], ["send 5¢ to @leo_test", 5], ["send 0.02 to @leo_test", 2], ["send .5 to @leo_test", 50],
    ["send 1.50 to @leo_test", 150], ["send 2.5 to @leo_test", 250], ["send $0.02 to @leo_test", 2], ["send 0.02 dollars to @leo_test", 2], ["send $2 to @leo_test", 200],
  ] as [string, number][]) assert.deepEqual(reads(`@heypocketpenny ${text}`), pays(cents), text);
  for (const text of ["send 0 to @leo_test", "send 0.00 to @leo_test", "tip @leo_test 0"]) assert.deepEqual(reads(`@heypocketpenny ${text}`), { no: "amount" }, text);
  for (const text of ["send 0.025 to @leo_test", "send 2.5 pennies to @leo_test", "send 5,000 to @leo_test", "send 2k to @leo_test", "tip @leo_test 5 10"]) assert.deepEqual(reads(`@heypocketpenny ${text}`), { no: "how" }, text);
});

test("without an amount it is their usual", () => {
  for (const text of ["tip @leo_test", "Tip @Leo_Test!", "please tip @leo_test 🎉", "tip @leo_test thanks", "send @leo_test", "pay @leo_test", "give @leo_test"]) assert.deepEqual(reads(`@heypocketpenny ${text}`), tips(), text);
  assert.deepEqual(reads("@heypocketpenny tip @leo_test for the thread"), tips("the thread"));
  assert.deepEqual(reads("@heypocketpenny pay @leo_test for lunch"), { no: "amount" }, "that has a price, and they forgot it");
  assert.deepEqual(reads("@heypocketpenny tip"), { no: "who" });
  assert.deepEqual(reads("@heypocketpenny tip leo_test"), { no: "how" });
  assert.deepEqual(reads("@heypocketpenny tip @leo_test tomorrow"), { no: "how" });
  for (const text of ["tip @leo_test @bo_test", "tip @leo_test and @bo_test", "tip @leo_test, @bo_test 5", "send @leo_test & @bo_test $5"]) assert.deepEqual(reads(`@heypocketpenny ${text}`), { no: "many" }, text);
});

test("our name can come last, when everything before it is an order", () => {
  assert.deepEqual(reads("tip @leo_test @heypocketpenny"), tips());
  assert.deepEqual(reads("Tip @leo_test 5 @heypocketpenny!"), pays(5));
  assert.deepEqual(reads("send $5 to @leo_test for lunch @heypocketpenny"), pays(500, "lunch"));
  for (const text of ["tip @leo_test with @heypocketpenny", "send @heypocketpenny", "tip your waiter @heypocketpenny", "send help @heypocketpenny", "I tip @leo_test @heypocketpenny", "don't tip @leo_test @heypocketpenny", "tip @leo_test and @bo_test @heypocketpenny", "tip @heypocketpenny"])
    assert.equal(reads(text), null, text);
  assert.deepEqual(reads("tip them @heypocketpenny", { under: LEO.id, from: 0 }), tips());
  assert.equal(reads("tip @heypocketpenny", { under: LEO.id, from: 0 }), null);
});

test("anything that is not all understood pays nobody, and says so", () => {
  for (const text of [
    "@heypocketpenny send $5 to @leo_test tomorrow", "@heypocketpenny send $5 to @leo_test and $5 to @bo_test", "@heypocketpenny send $5 to @leo_test @bo_test", "@heypocketpenny send $5 to @leo_test?",
    "@heypocketpenny send $5 to @leo_test for lunch. No, don't", "@heypocketpenny send $5 to @leo_test for lunch not dinner", "@heypocketpenny send $5 to @leo_test for lunch\nand $50 to @bo_test",
    "@heypocketpenny send $5 to @leo_test for lunch and $50 to @bo_test", "@heypocketpenny send $5k to @leo_test", "@heypocketpenny send $1,000 to @leo_test", "@heypocketpenny send €5 to @leo_test", "@heypocketpenny send $5.555 to @leo_test",
    "@heypocketpenny send $-5 to @leo_test", "@heypocketpenny send $5 to\u202E @leo_test", "@heypocketpenny send $5\u200B0 to @leo_test", "@heypocketpenny send $5\uFE0F\u20E3 to @leo_test", "@heypocketpenny send $5 to @leo_test https://t.co/abc",
    "@heypocketpenny send $5 to leo_test", "@heypocketpenny send $5 to @leo_test if he wins", "@heypocketpenny send $5 to @leo_test's mum", "@heypocketpenny send half of it to @leo_test", "@heypocketpenny send $5 to @leo_test for " + "a".repeat(61),
    ...["example", "every repost", "lunch, cancel that", "lunch, no", "lunch (joking)", "lunch after he lands", "lunch next week", "lunch and $5 to bo", "lunch and 5 to bo", "lunch don’t", "🚫", "lunch 👎", "-", "@bo_test"].map((n) => `@heypocketpenny send $5 to @leo_test for ${n}`),
    "@heypocketpenny send $5 to @leo_test ❌", "@heypocketpenny 🚫 send $5 to @leo_test".replace("🚫 send", "send 🚫"),
  ]) assert.deepEqual(reads(text), { no: "how" }, text);
  assert.deepEqual(reads("@heypocketpenny send"), { no: "who" });
  assert.deepEqual(reads("@heypocketpenny send $5"), { no: "who" });
  assert.deepEqual(reads("@heypocketpenny send him $5"), { no: "who" });
  for (const text of ["@heypocketpenny send $0 to @leo_test", "@heypocketpenny pay @leo_test for lunch"]) assert.deepEqual(reads(text), { no: "amount" }, text);
  assert.deepEqual(reads("@heypocketpenny send $5 to @heypocketpenny"), { no: "us" });
  assert.deepEqual(reads("@heypocketpenny send $5 to @ada_test", { named: [US, ADA] }), { no: "you" });
  assert.deepEqual(reads("@heypocketpenny send $5 to @nobody_test"), { no: "nobody", name: "nobody_test" }, "X linked nobody to that name");
});

test("what is not said to us is none of our business", () => {
  for (const text of [
    "send $5 to @leo_test", "I love @heypocketpenny, send $5 to @leo_test", "RT @bo_test: @heypocketpenny send $5 to @leo_test", "\"@heypocketpenny send $5 to @leo_test\"", ".@heypocketpenny send $5 to @leo_test",
    "@heypocketpenny don't send $5 to @leo_test", "@heypocketpenny is this real", "@heypocketpenny", "@heypocketpenny2 send $5 to @leo_test", "@bo_test @heypocketpenny send $5 to @leo_test", "@heypocketpenny sending $5 to @leo_test", "",
  ]) assert.equal(reads(text), null, text);
  assert.deepEqual(reads("@heypocketpenny stop"), { stop: true });
  assert.deepEqual(reads("@heypocketpenny Start."), { stop: false });
});

test("under somebody's post it goes to them, and what X put in front was not typed", () => {
  const under = { under: LEO.id }, front = "@Leo_Test @heypocketpenny ", from = front.length;
  for (const text of ["send $5", "tip him $5", "send $5 to them", "pay her 5 dollars"]) assert.deepEqual(reads(`@Leo_Test @heypocketpenny ${text}`, { ...under, from: 10 }), pays(500), text);
  assert.deepEqual(reads("@Leo_Test @heypocketpenny send $5 to @bo_test", { ...under, from: 10 }), pays(500, undefined, BO), "whoever is named goes first");
  assert.equal(reads(`${front}send $5`, { ...under, from }), null, "they never typed our name");
  assert.deepEqual(reads(`${front}@heypocketpenny send $5`, { ...under, from }), pays(500));
  assert.equal(reads(`${front}send $5`, under), null, "X does not say what was typed");
  assert.deepEqual(reads("@heypocketpenny send $5", { under: "77", from: 0 }), { no: "who" }, "X does not say who that is");
  assert.deepEqual(reads("@heypocketpenny send $5", { under: ADA.id, from: 0 }), { no: "you" }, "their own post");
  assert.deepEqual(reads("@heypocketpenny send $5", { under: US.id, from: 0 }), { no: "us" });
  for (const text of ["tip him", "tip them", "tip", "tip!", "send them"]) assert.deepEqual(reads(`@heypocketpenny ${text}`, { ...under, from: 0 }), tips(), text);
  for (const text of ["tip 5", "tip them 5", "send 5 to her"]) assert.deepEqual(reads(`@heypocketpenny ${text}`, { ...under, from: 0 }), pays(5), text);
  for (const text of ["send $5 for bo", "send $5 for Bill", "send $5 for lunch to bo", "send 5 for the ride to bo", "send 5 for bo pizza"]) assert.deepEqual(reads(`@heypocketpenny ${text}`, { ...under, from: 0 }), { no: "how" }, `${text}: that could be a person`);
  for (const [text, note] of [["tip 3 for the laugh", "the laugh"], ["send $5 for lunch", "lunch"], ["send him $5 for lunch", "lunch"], ["tip for this", "this"]]) assert.equal((reads(`@heypocketpenny ${text}`, { ...under, from: 0 }) as { order: { note?: string } }).order?.note, note, `${text}: that is a reason`);
  assert.deepEqual(reads("@heypocketpenny send", { ...under, from: 0 }), { no: "amount" });
  assert.deepEqual(reads("@heypocketpenny tip", { under: ADA.id, from: 0 }), { no: "you" }, "nobody tips themselves");
});

test("X calls some of it by two names, and what is missing is never guessed", () => {
  const raw = {
    id: "100", text: "@heypocketpenny send $5 to @Leo_Test https://t.co/pic", author_id: "2", created_at: "2026-12-26T10:00:00.000Z", display_text_range: [0, 34],
    entities: { mentions: [{ start: 0, end: 13, id: "1", username: "heypocketpenny" }, { start: 25, end: 34, id: "3", username: "Leo_Test" }, { id: null, username: "x" }], urls: [{ url: "https://t.co/pic", media_key: "3_1", expanded_url: "https://x.com/ada_test/status/100/photo/1" }] },
  };
  const p = postIn({ ...raw, edit_history_post_ids: ["100", "99"] }, new Map([["2", "ada_test"]]))!;
  assert.deepEqual([p.was, p.by, p.named.length, p.tails, p.from], [["99", "100"], ADA, 2, ["https://t.co/pic"], 0]);
  assert.deepEqual(readPost(p, US), pays(500), "a picture along with it changes nothing");
  assert.deepEqual(postIn({ ...raw, edit_history_tweet_ids: ["100"] })!.was, ["100"]);
  assert.equal(postIn(raw)!.was, undefined);
  for (const wrong of [null, {}, { ...raw, id: 100 }, { ...raw, id: "1; drop" }, { ...raw, author_id: undefined }, { ...raw, created_at: "soon" }, { ...raw, text: undefined }]) assert.equal(postIn(wrong), null);
  const under = postIn({ ...raw, text: "@heypocketpenny send $5", entities: { mentions: [{ id: "1", username: "heypocketpenny" }] }, in_reply_to_user_id: "3" }, new Map([["3", "Leo_Test"]]))!;
  assert.deepEqual(readPost(under, US), pays(500));
});
