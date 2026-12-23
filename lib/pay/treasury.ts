/* Keeps the demo supplied with test money, so many people can use it at once.

   Dollars are free here and never run out: each visitor gets an account of their
   own with $100 in it. Euros are scarce: there is one small stock, and every
   payment that lands goes straight back to the desk for the next person. */

import { randomBytes } from "node:crypto";
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import type { Cents } from "../money.ts";
import { PEOPLE } from "../people.ts";
import { keypair, ownerSigner, pennySigner } from "./keys.ts";
import {
  DOLLAR, EURO, balanceOf, exists, friendbot, giveBack, housekeep, net, openAccount, quote, sendDollars, toCents, units,
} from "./stellar.ts";
import type { Signer } from "./signing.ts";

export const START_CENTS: Cents = 10_000;
export const DAILY_LIMIT: Cents = 5_000;
const CHANNELS = 5;
const READY_AHEAD = 3;
const NEW_PER_HOUR = 200;

export type Visitor = { account: string; owner: Signer };

const bank = keypair("bank");
const channels = Array.from({ length: CHANNELS }, (_, i) => keypair(`channel ${i}`));
const friends = new Map(PEOPLE.map((p) => [p.id, keypair(`friend ${p.id}`)]));
export const penny = pennySigner(net.keyVerifier);
export const addressOf = (personId: string) => friends.get(personId)!.publicKey();

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Keeps at it for as long as a bad line may last. Only for things that are safe to do twice. */
export async function retry<T>(what: string, seconds: number, fn: () => Promise<T>, isFinal: (e: unknown) => boolean = () => false): Promise<T> {
  const giveUp = Date.now() + seconds * 1_000;
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (isFinal(e) || Date.now() > giveUp) throw e;
      console.warn(`penny: ${what}, try ${i}: ${(e as Error).message}`);
      await pause(Math.min(1_000 * i, 5_000));
    }
  }
}

/** One at a time, in the order they came. */
function queue() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = last.then(fn, fn);
    last = run.catch(() => {});
    return run;
  };
}

// ---------- channels: an account can have one transaction in the air at a time, so payments share five ----------

const free = [...channels];
const waitingForChannel: ((k: Keypair) => void)[] = [];
export async function withChannel<T>(fn: (channel: Keypair) => Promise<T>): Promise<T> {
  const channel = free.shift() ?? (await new Promise<Keypair>((r) => waitingForChannel.push(r)));
  try { return await fn(channel); }
  finally {
    const next = waitingForChannel.shift();
    if (next) next(channel); else free.push(channel);
  }
}

// ---------- the bank: test dollars, bought with free test coins ----------

const atBank = queue();

const setUp = () => retry("setting up", 180, async () => {
  if (!(await exists(bank.publicKey()))) await friendbot(bank.publicKey());
  const missing: Keypair[] = [];
  for (const k of [...channels, ...friends.values()]) if (!(await exists(k.publicKey()))) missing.push(k);
  if (missing.length) {
    const isFriend = (k: Keypair) => [...friends.values()].includes(k);
    await housekeep(bank, [
      ...missing.map((k) => Operation.createAccount({ destination: k.publicKey(), startingBalance: isFriend(k) ? "20" : "100" })),
      ...missing.filter(isFriend).flatMap((k) => [DOLLAR, EURO].map((asset) => Operation.changeTrust({ asset, source: k.publicKey() }))),
    ], missing.filter(isFriend));
  }
});

async function topUpDollars() {
  if ((await balanceOf(net.dollar.contract, bank.publicKey()).catch(() => 0n)) >= units(START_CENTS)) return;
  const coins = await balanceOf(Asset.native().contractId(net.passphrase), bank.publicKey());
  if (coins < 1_000n * 10_000_000n) {
    const fresh = Keypair.random();
    await friendbot(fresh.publicKey());
    await housekeep(fresh, [Operation.accountMerge({ destination: bank.publicKey() })]);
  }
  await housekeep(bank, [
    Operation.changeTrust({ asset: DOLLAR }),
    Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "900", destination: bank.publicKey(), destAsset: DOLLAR, destAmount: "1000" }),
  ]);
}

// ---------- an account for each visitor ----------

let ready: Promise<void> | undefined;
const start = () => (ready ??= setUp().catch((e) => { ready = undefined; throw e; }));

const openOne = () => retry("opening an account", 180, async (): Promise<Visitor> => {
  await start();
  const salt = randomBytes(32);
  const owner = ownerSigner(net.passkeyVerifier, salt.toString("hex"));
  const account = await withChannel(async (channel) => {
    const { op, address } = openAccount(channel.publicKey(), salt, owner, penny, units(DAILY_LIMIT));
    await housekeep(channel, [op]);
    return address;
  });
  await atBank(async () => {
    await topUpDollars();
    await housekeep(bank, [sendDollars(bank.publicKey(), account, units(START_CENTS), false).op]);
  });
  return { account, owner };
});

const shelf: Promise<Visitor>[] = [];
let opened: number[] = [];
function stockShelf() {
  while (shelf.length < READY_AHEAD) {
    const next = openOne();
    next.catch(() => { const i = shelf.indexOf(next); if (i >= 0) shelf.splice(i, 1); });
    shelf.push(next);
  }
}

/** Gets accounts and today's rate ready before anyone asks. */
export function warmUp() {
  stockShelf();
  void market();
}

/** True while there is room for one more person this hour. */
export function roomForOneMore(now = Date.now()) {
  opened = opened.filter((t) => now - t < 3_600_000);
  return opened.length < NEW_PER_HOUR;
}
export function takeAccount(): Promise<Visitor> {
  opened.push(Date.now());
  const taken = shelf.shift() ?? openOne();
  stockShelf();
  return taken;
}

// ---------- euros: one small stock, shared in turn ----------

let onDesk = 0n;
let out = 0n;
let promised = 0n;
let rateMicros = 0;
let readAt = 0;

async function readDesk() {
  const holders = PEOPLE.filter((p) => p.currency === "EUR").map((p) => balanceOf(net.euro.contract, addressOf(p.id)).catch(() => 0n));
  const [desk, euros, ...held] = await Promise.all([balanceOf(net.euro.contract, net.desk), quote(units(100_000)), ...holders]);
  onDesk = desk;
  out = held.reduce((a, b) => a + b, 0n);
  rateMicros = Number(euros / 10_000n);
  readAt = Date.now();
}
let reading: Promise<void> | undefined;
const FRESH_FOR = 120_000;
/** The rate the desk pays, and the most euros that could land. A recent one is given at once and looked up again
    behind the reply: the rate is checked once more before anything is signed. */
export async function market(): Promise<{ rateMicros: number; euroRoom: Cents; fresh: boolean }> {
  const age = () => Date.now() - readAt;
  if (age() > 20_000) {
    const next = (reading ??= readDesk().finally(() => { reading = undefined; })).catch(() => {});
    if (age() > FRESH_FOR) await Promise.race([next, pause(10_000)]);
  }
  return { rateMicros, euroRoom: Math.max(0, toCents(onDesk + out) - 1), fresh: age() < FRESH_FOR };
}

type Turn = { euros: bigint; go(): void };
const line: Turn[] = [];
function serve() {
  while (line.length && onDesk - promised >= line[0].euros) {
    const turn = line.shift()!;
    promised += turn.euros;
    turn.go();
  }
}
/** Holds back `euros` for one payment. Waits its turn when others have them. */
export async function reserveEuros(euros: bigint, patience = 240_000): Promise<() => void> {
  await new Promise<void>((resolve, reject) => {
    const turn: Turn = { euros, go: () => { clearTimeout(timer); resolve(); } };
    const timer = setTimeout(() => {
      line.splice(line.indexOf(turn), 1);
      reject(new Error("no euros free"));
    }, patience);
    line.push(turn);
    serve();
    if (line.includes(turn)) void collect();
  });
  let done = false;
  return () => { if (!done) { done = true; promised -= euros; serve(); } };
}

const returning = new Map<string, Promise<void>>();
/** Sends a friend's euros back to the desk. */
export function returnEuros(personId: string): Promise<void> {
  const before = returning.get(personId) ?? Promise.resolve();
  const run = before.then(() => retry("returning euros", 300, async () => {
    const kp = friends.get(personId)!;
    const held = await balanceOf(net.euro.contract, kp.publicKey());
    if (held > 0n) await housekeep(kp, [giveBack(kp.publicKey(), held)]);
    await readDesk();
    serve();
  })).catch((e) => console.error(`penny: euros still with ${personId}: ${(e as Error).message}`));
  returning.set(personId, run);
  return run;
}
async function collect() {
  await start().catch(() => {});
  await readDesk().catch(() => {});
  serve();
  if (line.length) await Promise.all(PEOPLE.filter((p) => p.currency === "EUR").map((p) => returnEuros(p.id)));
}
/** Euros that left the desk since it was last read. */
export const leftDesk = (euros: bigint) => { onDesk -= euros; out += euros; };
