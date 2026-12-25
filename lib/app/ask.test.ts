import assert from "node:assert/strict";
import { test } from "node:test";
import { askOf, shares } from "./ask.ts";
import { draftOf } from "./draft.ts";
import type { Friend } from "./types.ts";

const friend = (name: string): Friend => ({ id: name.toLowerCase(), name, look: { face: "smile", metal: "gold", sky: "sea" } });
const maya = friend("Maya"), ben = friend("Ben"), all = [maya, ben];

test("a bill is divided to the last penny", () => {
  assert.deepEqual(shares(6_000, 2, true), { mine: 2_000, theirs: [2_000, 2_000] });
  assert.deepEqual(shares(1_000, 2, true), { mine: 334, theirs: [333, 333] });
  assert.deepEqual(shares(1_000, 3, false), { mine: 0, theirs: [334, 333, 333] });
  assert.deepEqual(shares(1_200, 1, false), { mine: 0, theirs: [1_200] });
  assert.equal(shares(2, 3, false), null);
  assert.equal(shares(500, 0, true), null);
  for (const [c, n, me] of [[999, 4, true], [1, 1, false], [20_000, 7, false]] as const) {
    const s = shares(c, n, me)!;
    assert.equal(s.mine + s.theirs.reduce((a, b) => a + b, 0), c);
  }
});
test("asking, the way people type it", () => {
  assert.deepEqual(askOf("ask maya 12 for lunch", all), { people: [maya], cents: 1_200, note: "lunch" });
  assert.deepEqual(askOf("Ask Maya for $12 for lunch", all), { people: [maya], cents: 1_200, note: "lunch" });
  assert.deepEqual(askOf("request 60 from maya and ben for dinner", all), { people: [maya, ben], cents: 6_000, note: "dinner" });
  assert.deepEqual(askOf("ask ben for 5 pennies", all), { people: [ben], cents: 5 });
  assert.deepEqual(askOf("ask for 12", all), { cents: 1_200 });
  assert.deepEqual(askOf("ask maya 5 for 2 coffees", all), { people: [maya], cents: 500, note: "2 coffees" });
  assert.deepEqual(askOf("ask", all), {});
  assert.equal(askOf("maya 12 for asking", all), null);
  assert.equal(askOf("askari 12", all), null);
});
test("every week and every month are not what it is for", () => {
  assert.deepEqual(draftOf("maya 20 every month", all), { who: { person: maya }, cents: 2_000, note: undefined, every: "month" });
  assert.deepEqual(draftOf("maya 20 for rent every week", all), { who: { person: maya }, cents: 2_000, note: "rent", every: "week" });
  assert.deepEqual(draftOf("maya 20 monthly for rent", all), { who: { person: maya }, cents: 2_000, note: "rent", every: "month" });
  assert.equal(draftOf("maya 20 for rent", all)!.every, undefined);
});
