/* Penny's own side of things when the people are real.

   She puts up her contracts once, opens accounts, and pays the small cost of every
   payment, all from one account of hers: the house. Somebody fills it before she
   can start. It never holds anybody's money.

   Each person can also have a door: an ordinary address anyone can pay into, exchanges
   too, which cannot pay an account like ours directly. Whatever comes to a door is
   carried to its owner's account and nowhere else. */

import { Address, Asset, Operation } from "@stellar/stellar-sdk";
import type { Cents } from "../money.ts";
import { REAL } from "../mode.ts";
import { channels, pause, penny, queue, retry, withChannel } from "./channels.ts";
import { keypair } from "./keys.ts";
import { VENUE, contractAddress, net, saltOf, wasmOf, type Part } from "./network.ts";
import { shop } from "./shop.ts";
import { addr, call, i128, sha256, struct, u32, u64, type Key } from "./signing.ts";
import { DOLLAR, balanceOf, exists, friendbot, heldBy, housekeep, isUp, openAccount, readContract, toCents, units } from "./stellar.ts";

export const DAILY_LIMIT: Cents = 5_000;
const COIN = 10_000_000n;
/** What each contract costs to put up, from a dry run on the real network on 24 December 2026, rounded up. */
const COST: Record<Part, bigint> = { passkeyVerifier: 21n, keyVerifier: 5n, spendingLimit: 18n, market: 20n, account: 51n };
/** What an account that sends payments starts with, and gets again when it is nearly out. */
const FOR_A_CHANNEL = 5n, NEARLY_OUT = 2n;
/** Kept back, so that payments go on when no more accounts can be opened. */
const KEPT_BACK = 10n;
const MOST_FOR_SETUP = 60n * COIN;

const bank = keypair("bank");
const atBank = queue();
export type House = {
  address: string;
  /** what is in the house, in the network's own coin */
  has: number;
  /** what is still missing before she can start */
  needs: number;
  step: "looking" | "waiting" | "setting up" | "open";
};
let house: House = { address: bank.publicKey(), has: 0, needs: 0, step: "looking" };
export const theHouse = () => house;
const coins = (n: bigint) => Number(n) / Number(COIN);

const parts: { part: Part; args?: () => ReturnType<typeof addr>[] }[] = [
  { part: "keyVerifier", args: () => [] },
  { part: "passkeyVerifier", args: () => [] },
  { part: "spendingLimit", args: () => [] },
  // a payment may land at most 1% under the public price, and that price may be an hour old
  { part: "market", args: () => [struct({
    dollar: addr(net.dollar.contract), euro: addr(net.euro.contract), venue: addr(REAL ? VENUE : net.desk), oracle: addr(net.oracle),
    max_below_bps: u32(100), max_age: u64(3_600),
  })] },
  // only its code: everybody gets one of their own
  { part: "account" },
];
const whereIs = (part: Part) => contractAddress(net.passphrase, bank.publicKey(), saltOf(part));

/** Looks at what is there and does what is missing. Every step can be done again. */
async function setUp(): Promise<boolean> {
  const missing = await Promise.all(parts.map(async (p) => {
    const code = wasmOf(p.part);
    const [hasCode, isThere] = await Promise.all([isUp({ code: sha256(code) }), p.args ? isUp({ contract: whereIs(p.part) }) : true]);
    return { ...p, code, hasCode, isThere };
  }));
  const quiet = (await Promise.all(channels.map(async (k) => ((await exists(k.publicKey())) ? [] : [k])))).flat();
  if (!REAL && !(await exists(bank.publicKey()))) await friendbot(bank.publicKey());

  const has = (await heldBy(bank.publicKey())) ?? 0n;
  const costs = missing.filter((p) => !p.hasCode).reduce((sum, p) => sum + COST[p.part], 0n) + BigInt(quiet.length) * FOR_A_CHANNEL;
  const needs = costs ? (costs + KEPT_BACK) * COIN - has : 0n;
  house = { ...house, has: coins(has), needs: needs > 0n ? Math.ceil(coins(needs)) : 0, step: needs > 0n ? "waiting" : "setting up" };
  if (needs > 0n) return false;

  for (const { part, args, code, hasCode, isThere } of missing) {
    if (!hasCode) await atBank(() => housekeep(bank, [Operation.uploadContractWasm({ wasm: code })], [], MOST_FOR_SETUP));
    if (!isThere) await atBank(() => housekeep(bank, [Operation.createCustomContract({
      address: new Address(bank.publicKey()), wasmHash: sha256(code), salt: saltOf(part), constructorArgs: args!(),
    })], [], MOST_FOR_SETUP));
  }
  if (quiet.length) await atBank(() => housekeep(bank, quiet.map((k) => Operation.createAccount({ destination: k.publicKey(), startingBalance: `${FOR_A_CHANNEL}` }))));
  house = { ...house, has: coins((await heldBy(bank.publicKey())) ?? 0n), needs: 0, step: "open" };
  return true;
}

/** Keeps the accounts that send payments from running dry. */
async function tend() {
  const [has, ...sending] = await Promise.all([bank, ...channels].map((k) => heldBy(k.publicKey())));
  house = { ...house, has: coins(has ?? 0n) };
  if (house.has < 20) console.warn(`penny: ${house.has} XLM left in the house, at ${house.address}. Add some soon.`);
  const dry = channels.filter((_, i) => (sending[i] ?? 0n) < NEARLY_OUT * COIN);
  if (dry.length && (has ?? 0n) > BigInt(dry.length) * FOR_A_CHANNEL * COIN)
    await atBank(() => housekeep(bank, dry.map((k) => Operation.payment({ destination: k.publicKey(), asset: Asset.native(), amount: `${FOR_A_CHANNEL}` }))));
}

let opening: Promise<void> | undefined;
/** Starts as soon as the house has been filled, and goes on looking after it. */
export function openHouse(): Promise<void> {
  return (opening ??= (async () => {
    let said = "";
    for (;;) {
      try { if (await setUp()) break; }
      catch (e) { console.warn(`penny: opening the house: ${(e as Error).message}`); }
      const now = house.step === "waiting" ? `penny: closed until ${house.needs} more XLM come to ${house.address}` : "";
      if (now && now !== said) console.log(said = now);
      await pause(20_000);
    }
    console.log(`penny: open, with ${house.has} XLM in the house`);
    setInterval(() => void tend().catch((e) => console.warn(`penny: looking after the house: ${(e as Error).message}`)), 10 * 60_000).unref();
  })());
}

// ---------- accounts ----------

export type Opened = { account: string; salt: string };
export const addressFor = (salt: string) => contractAddress(net.passphrase, bank.publicKey(), Buffer.from(salt, "hex"));
/** Whether there is enough in the house for one more person, with their door. */
export const roomInTheHouse = () => house.step === "open" && house.has > Number(KEPT_BACK);

/** An account whose only owner is this passkey. Nobody else, Penny included, can ever take that over.
    Asking again with the same salt finds the same account. */
export const openFor = (owner: Key, salt: string): Promise<Opened> => retry("opening an account", 180, () => atBank(async () => {
  const { op, address } = openAccount(bank.publicKey(), Buffer.from(salt, "hex"), owner, penny, units(DAILY_LIMIT));
  if (!(await isUp({ contract: address }))) await housekeep(bank, [op]);
  return { account: address, salt };
}));

/** Who owns the account at this address, asked of the network itself. Null when nobody has it. */
export async function ownerOf(account: string): Promise<Key | null> {
  if (!(await isUp({ contract: account }))) return null;
  const rule: { signers: unknown[][] } = await readContract(call(account, "get_context_rule", u32(0)));
  const publicKey = rule.signers[0]?.find((part) => part instanceof Uint8Array && part.length === 65) as Uint8Array | undefined;
  return publicKey ? { verifier: net.passkeyVerifier, publicKey } : null;
}

export async function holds(account: string): Promise<{ dollars: Cents; euros: Cents }> {
  const [dollars, euros] = await Promise.all([net.dollar, net.euro].map((c) => balanceOf(c.contract, account)));
  return { dollars: toCents(dollars), euros: toCents(euros) };
}

// ---------- today's rate ----------

/** Asked for a larger amount than most, and shaved a little, so that what Penny promises is what they get, or more. */
const ASKED_FOR = units(20_000), PROMISED = REAL ? 997n : 1_000n;
let rate = { micros: 0, at: 0 };
let reading: Promise<void> | undefined;
const FRESH_FOR = 120_000;
export async function marketNow(): Promise<{ rateMicros: number; fresh: boolean }> {
  const age = () => Date.now() - rate.at;
  if (age() > 20_000) {
    const next = (reading ??= shop.way(ASKED_FOR)
      .then(({ euros }) => { rate = { micros: Number((euros * 1_000_000n * PROMISED) / (ASKED_FOR * 1_000n)), at: Date.now() }; })
      .finally(() => { reading = undefined; })).catch(() => {});
    if (age() > FRESH_FOR) await Promise.race([next, pause(10_000)]);
  }
  return { rateMicros: rate.micros, fresh: age() < FRESH_FOR };
}

// ---------- doors: an ordinary address for money to come in by ----------

const doorOf = (salt: string) => keypair(`door ${salt}`);

/** Puts up a person's door the first time they want one. The house lends it the deposit every address needs. */
export async function openDoor(salt: string): Promise<string> {
  const door = doorOf(salt), at = door.publicKey();
  await retry("opening a door", 60, () => atBank(async () => {
    if (await exists(at)) return;
    await housekeep(bank, [
      Operation.beginSponsoringFutureReserves({ sponsoredId: at }),
      Operation.createAccount({ destination: at, startingBalance: "0" }),
      Operation.changeTrust({ asset: DOLLAR, source: at }),
      Operation.endSponsoringFutureReserves({ source: at }),
    ], [door]);
  }));
  return at;
}

const carrying = new Map<string, Promise<Cents>>();
/** Carries whatever is at a door to its owner's account, and says how much that was. All of it goes or none does,
    so doing it twice can only find an empty door. */
export function carryIn({ account, salt }: Opened): Promise<Cents> {
  const now = carrying.get(salt) ?? (async () => {
    const door = doorOf(salt), held = (await heldBy(door.publicKey(), net.dollar)) ?? 0n;
    // less than a cent waits for more
    if (toCents(held) < 1) return 0;
    await withChannel((channel) => housekeep(channel, [
      Operation.invokeContractFunction({
        contract: net.dollar.contract, function: "transfer", args: [addr(door.publicKey()), addr(account), i128(held)], source: door.publicKey(),
      }),
    ], [door]));
    return toCents(held);
  })().finally(() => carrying.delete(salt));
  carrying.set(salt, now);
  return now;
}
