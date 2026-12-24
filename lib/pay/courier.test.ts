import assert from "node:assert/strict";
import { test } from "node:test";
import { carry, itLeft, outlive, type Found, type Network, type Pace, type Ticket } from "./courier.ts";

const ticket: Ticket = { hash: "abc", envelope: "signed once", until: 100 };
const LANDED: Found = { status: "landed", euros: 5n };
const NOWHERE: Found = { status: "unknown" };

/** A pretend network on a pretend clock. One ledger closes every five seconds, starting at 90. */
function world(plan: { lands?: number; fails?: number; down?: [number, number]; rejects?: boolean; oneServerDown?: boolean; losesAnswer?: boolean; othersLandIt?: boolean; balanceDown?: number }) {
  let t = 0;
  const seen: string[] = [];
  const isDown = () => plan.down && t >= plan.down[0] && t < plan.down[1];
  const guard = () => { if (isDown()) throw new Error("unreachable"); };
  const state = (): Found => (plan.lands != null && t >= plan.lands ? LANDED : plan.fails != null && t >= plan.fails ? { status: "failed" } : NOWHERE);
  const net: Network = {
    async submit(x) { seen.push(x.envelope); if (plan.losesAnswer && seen.length === 1) throw new Error("no answer"); guard(); return plan.rejects ? "rejected" : "taken"; },
    async look() { guard(); return state(); },
    async lookEverywhere() { guard(); if (plan.oneServerDown && state().status === "unknown") throw new Error("one is down"); return state(); },
    async moneyLeft() { guard(); if (plan.balanceDown && t < plan.balanceDown) throw new Error("no answer"); return !!plan.othersLandIt; },
    async ledger() { guard(); return 90 + Math.floor(t / 5_000); },
  };
  const pace: Pace = { every: 400, slowAfter: 15_000, resendEvery: 6_000, now: () => t, async sleep(ms) { t += ms; if (t > 900_000) throw new Error("still looking after 15 minutes"); } };
  return { net, pace, seen, time: () => t };
}

test("says landed as soon as the network does", async () => {
  const w = world({ lands: 5_000 });
  assert.deepEqual(await carry(w.net, ticket, () => assert.fail("not slow"), w.pace), { status: "landed", hash: "abc", euros: 5n });
  assert.ok(w.time() < 6_000);
});

test("says once that it is slow, and still finds it when it lands late", async () => {
  const w = world({ lands: 48_000 });
  let slow = 0;
  assert.equal((await carry(w.net, ticket, () => slow++, w.pace)).status, "landed");
  assert.equal(slow, 1);
});

test("only ever sends the one signed copy", async () => {
  const w = world({ lands: 48_000 });
  await carry(w.net, ticket, undefined, w.pace);
  assert.ok(w.seen.length > 3);
  assert.deepEqual(new Set(w.seen), new Set(["signed once"]));
});

test("does not give up while the approval can still land", async () => {
  const w = world({});
  assert.equal((await carry(w.net, ticket, undefined, w.pace)).status, "failed");
  assert.ok(w.time() >= 55_000, "ledger 101 closes at 55 seconds");
});

test("a lost answer is not a no", async () => {
  const w = world({ lands: 9_000, losesAnswer: true });
  assert.equal((await carry(w.net, ticket, undefined, w.pace)).status, "landed");
});

test("the network going away after sending is not a no either", async () => {
  const w = world({ lands: 4_000, down: [1_000, 180_000] });
  let slow = 0;
  assert.equal((await carry(w.net, ticket, () => slow++, w.pace)).status, "landed");
  assert.equal(slow, 1);
  assert.ok(w.time() >= 180_000);
});

test("one silent server is not enough to say it never left", async () => {
  const w = world({ oneServerDown: true });
  await assert.rejects(carry(w.net, ticket, undefined, w.pace), /still looking/);
});

test("refused at the door, or failed on the way: not a no until the approval runs out", async () => {
  for (const plan of [{ rejects: true }, { fails: 5_000 }]) {
    const w = world(plan);
    let slow = 0;
    assert.equal((await carry(w.net, ticket, () => slow++, w.pace)).status, "failed");
    assert.ok(w.time() >= 55_000);
    assert.equal(slow, 1);
  }
});

test("someone else sent the same approval: the money left, and Penny says so", async () => {
  for (const plan of [{ fails: 5_000 }, { rejects: true }, {}]) {
    const w = world({ ...plan, othersLandIt: true });
    assert.deepEqual(await carry(w.net, ticket, undefined, w.pace), { status: "landed" });
  }
});

test("never says it stayed without having looked at the account", async () => {
  const w = world({ rejects: true, balanceDown: 200_000 });
  assert.equal((await carry(w.net, ticket, undefined, w.pace)).status, "failed");
  assert.ok(w.time() >= 200_000);
});

test("refused on a second try means nothing, because the first may have arrived", async () => {
  const w = world({ lands: 20_000, losesAnswer: true, rejects: true });
  assert.equal((await carry(w.net, ticket, undefined, w.pace)).status, "landed");
});

test("signed but never sent: no verdict until the approval has run out and the account was counted", async () => {
  for (const othersLandIt of [false, true]) {
    const w = world({ othersLandIt, balanceDown: 70_000 });
    assert.equal(await outlive(w.net, ticket, w.pace), othersLandIt);
    assert.ok(w.time() >= 70_000);
  }
});

test("a smaller balance is no proof that this payment left, only its own mark is", () => {
  assert.equal(itLeft(100n, 80n, [{ amount: 20n, mine: true }]), true);
  assert.equal(itLeft(100n, 180n, [{ amount: 20n, mine: true }]), true, "paid themselves meanwhile");
  assert.equal(itLeft(100n, 80n, [{ amount: 20n, mine: false }]), false, "the one before it, counted late");
  assert.equal(itLeft(100n, 100n, []), false);
  assert.throws(() => itLeft(100n, 80n, [], true), "gone, and nothing says where: no verdict yet");
  assert.throws(() => itLeft(100n, 70n, [{ amount: 20n, mine: false }], true));
  assert.equal(itLeft(100n, 80n, []), false, "but an owner who moves money without us cannot keep everybody waiting");
  assert.deepEqual([itLeft(100n, 80n), itLeft(100n, 100n)], [true, false], "too long ago for a list");
});
