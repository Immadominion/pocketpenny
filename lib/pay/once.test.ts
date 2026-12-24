import assert from "node:assert/strict";
import { test } from "node:test";
import { inMemory, type Keep } from "../keep.ts";
import { itLeft, type Network, type Pace } from "./courier.ts";
import { openBook, payOnce, type Result, type Steps } from "./once.ts";

const ID = "leo.1.0", UNTIL = 12, NEVER = new Promise<never>(() => {});

/** A network that takes an approval's number once, and forgets it when the approval runs out, like the real one. */
function world({ thief = false, refuses = false, paidMeanwhile = false, countedLate = false } = {}) {
  const w = {
    ledger: 100, dollars: 100n, paid: 0, signed: 0,
    used: new Map<string, number>(), landed: new Set<string>(), air: new Map<string, { number: string; until: number }>(),
    land(number: string, until: number) {
      if (w.ledger > until || (w.used.get(number) ?? 0) >= w.ledger) return false;
      w.used.set(number, until);
      w.paid++;
      w.dollars -= 20n;
      return true;
    },
    /** A server that saw an approval and sends it on by itself, late. */
    stolen: undefined as { number: string; until: number } | undefined,
    tick() {
      w.ledger++;
      // somebody else pays this account while its own payment is in doubt
      if (paidMeanwhile) w.dollars += 50n;
      if (thief && w.stolen && w.ledger === w.stolen.until - 1) w.land(w.stolen.number, w.stolen.until);
      for (const [hash, t] of w.air) { w.air.delete(hash); if (w.land(t.number, t.until)) w.landed.add(hash); }
    },
    refuses,
    /** What an account paid just before this, and the server that counts the money had not heard of. */
    unheard: countedLate ? 30n : 0n,
  };
  return w;
}
type World = ReturnType<typeof world>;

/** One run of the server. It stops for good at step `at`, just before that step happens or just after. */
function server(w: World, keep: Keep, at = Infinity, side: "before" | "after" = "before") {
  let n = 0, stop = () => {}, dead = false;
  const stopped = new Promise<"stopped">((r) => { stop = () => { dead = true; r("stopped"); }; });
  const step = async <T>(what: () => T): Promise<T> => {
    if (dead) return NEVER;
    const mine = ++n;
    if (mine === at && side === "before") { stop(); return NEVER; }
    const got = what();
    if (mine === at) { stop(); return NEVER; }
    return got;
  };
  const steps: Steps = {
    approve: () => step(() => { w.signed++; return { entry: `approval ${w.signed}`, until: w.ledger + UNTIL, account: "C", dollars: `${w.dollars + w.unheard}` }; }),
    seal: (signed, channel) => step(() => {
      // from here on somebody else has seen it
      w.stolen = { number: ID, until: signed.until };
      if (w.refuses || w.ledger > signed.until || (w.used.get(ID) ?? 0) >= w.ledger) throw new Error("refused");
      return { hash: `${signed.entry} on ${channel}`, envelope: JSON.stringify({ number: ID, until: signed.until }) };
    }),
    whyNot: () => "refused",
    withChannel: (fn, held) => fn(held ?? `channel ${w.ledger}`),
    landed: ({ hash }) => ({ status: "landed", ...(hash ? { receipt: hash } : {}) }),
  };
  const network: Network = {
    submit: (t) => step(() => { if (w.ledger > t.until || w.landed.has(t.hash)) return "rejected" as const; w.air.set(t.hash, JSON.parse(t.envelope)); return "taken" as const; }),
    look: (hash) => step(() => ({ status: w.landed.has(hash) ? "landed" as const : "unknown" as const })),
    lookEverywhere: (hash) => step(() => ({ status: w.landed.has(hash) ? "landed" as const : "unknown" as const })),
    ledger: () => step(() => w.ledger),
    moneyLeft: (t) => step(() => itLeft(t.before!.dollars, w.dollars, [
      { amount: w.unheard, mine: false }, ...(w.used.get(t.before!.payment) === t.until ? [{ amount: 20n, mine: true }] : []),
    ])),
  };
  let clock = 0;
  const pace: Pace = { every: 400, slowAfter: 15_000, resendEvery: 6_000, now: () => clock, sleep: (ms) => step(() => { clock += Math.max(ms, 2_500); w.tick(); }) };
  let slow = 0;
  return { run: () => Promise.race([payOnce(ID, openBook(keep), network, steps, { leaving() {}, slow() { slow++; } }, pace), stopped]), alive: () => !dead, slow: () => slow };
}

for (const [name, kind] of [["on a good day", {}], ["when somebody else sends the approval on", { thief: true }], ["when the network says no", { refuses: true }], ["when it says no and somebody sends it on anyway", { thief: true, refuses: true }],
  ["when they are paid themselves in the middle of that", { thief: true, refuses: true, paidMeanwhile: true }],
  ["when the network says no, and their last payment was not counted yet", { refuses: true, countedLate: true }],
  ["when it goes through, and their last payment was not counted yet", { countedLate: true }]] as const) {
  test(`stopped at any step, it pays at most once and tells the truth: ${name}`, async () => {
    let stops = 0;
    for (const down of [0, 3, 11, 12, 13, 40]) for (const side of ["before", "after"] as const) for (let at = 1; ; at++) {
      const w = world(kind), keep = inMemory(), first = server(w, keep, at, side);
      const early = await first.run();
      if (first.alive()) { assert.equal((early as Result).status === "landed", w.paid === 1); break; }
      stops++;
      for (let i = 0; i < down; i++) w.tick();
      const where = `stopped ${side} step ${at}, back after ${down} ledgers`;
      const there = w.landed.size > 0, second = server(w, keep), end = await second.run() as Result;
      assert.ok(w.paid <= 1, `${where}: paid ${w.paid} times`);
      assert.equal(end.status === "landed", w.paid === 1, `${where}: said ${end.status}, paid ${w.paid}`);
      assert.deepEqual(openBook(keep).channels(), [], `${where}: a channel is still held`);
      if (name === "on a good day" && end.status === "landed") assert.ok(end.receipt, `${where}: no receipt`);
      if (there) assert.equal(second.slow(), 0, `${where}: worried them for nothing`);
      // nothing left lying around can change that later, and asking again gives the same answer
      for (let i = 0; i < 40; i++) w.tick();
      assert.deepEqual(await server(w, keep).run(), end, where);
      assert.equal(end.status === "landed", w.paid === 1, `${where}: changed afterwards`);
    }
    assert.ok(stops > 40, `only ${stops} stops`);
  });
}

test("stopped twice in a row, still once", async () => {
  for (let a = 1; a < 14; a++) for (let b = 1; b < 14; b++) {
    const w = world(), keep = inMemory();
    await server(w, keep, a, "after").run();
    w.tick();
    await server(w, keep, b, "after").run();
    const end = await server(w, keep).run() as Result;
    assert.ok(w.paid <= 1 && (end.status === "landed") === (w.paid === 1), `${a}, then ${b}: said ${end.status}, paid ${w.paid}`);
  }
});

test("a disk that refuses to write stops the payment before anybody sees it", async () => {
  const w = world(), keep = inMemory(), full = { ...keep, put() { throw new Error("disk full"); } };
  const said = console.error; console.error = () => {};
  try { assert.deepEqual(await server(w, full).run(), { status: "failed", why: "no line" }); }
  finally { console.error = said; }
  for (let i = 0; i < 40; i++) w.tick();
  assert.deepEqual([w.paid, w.stolen], [0, undefined]);
});
