/* What running this takes, all paid from one account of ours: the house.

   It opens people's accounts and pays the small cost of every payment. The contracts those
   take are on the network already, so a few dollars go a long way. Somebody fills it before
   anything can start. It never holds anybody's money.

   Each person can also have a door: an ordinary address anyone can pay into, exchanges
   too, which cannot pay an account like ours directly. Whatever comes to a door is
   carried to its owner's account and nowhere else. */

import { Address, Asset, Operation, StrKey } from "@stellar/stellar-sdk";
import type { Cents } from "../money.ts";
import { EUROS, REAL } from "../mode.ts";
import { channels, pause, queue, retry, withChannel } from "./channels.ts";
import { keypair } from "./keys.ts";
import { MARKET, MARKET_AT, MARKET_SALT, DESK_SALT, POOL_SALT, VENUE, contractAddress, net, wasmOf } from "./network.ts";
import { wayToEuros } from "./euros.ts";
import { practiceDollars } from "./practice.ts";
import { addr, call, i128, sha256, struct, u32, u64, type Key } from "./signing.ts";
import { A_PERSON, KEPT_BACK, NO_SEATS, seatsFor, type Seats } from "./seats.ts";
import { canReceive, readBegin } from "./send.ts";
import { DOLLAR, EURO, Refused, balanceOf, carryOut, codeOf, daysAwake, dollarsFor, exists, friendbot, giveBack, helped, housekeep, isUp, keepAwake, lyingAt, needsMemo, network, openAccount, priceEnds, readContract, spendable, toCents, units, written7, type Up } from "./stellar.ts";

/** Somebody's account, and what its address and its door grow from. */
export type Wallet = { account: string; salt: string };

export const DAILY_LIMIT: Cents = 5_000;
const COIN = 10_000_000n;
/** What our market costs to put up, from a dry run on the real network on 25 December 2026, rounded up. Only when there are euros. */
const FOR_THE_MARKET = 20n;
/** What an account that sends payments starts with, and gets again when it is nearly out. Half of it stays put, because every address needs that. A payment takes about 0.005. */
const FOR_A_CHANNEL = 2n, NEARLY_OUT = COIN / 2n;
/** What has to be left before the first one can come in. */
const TO_BEGIN = BigInt(KEPT_BACK + A_PERSON);
/** For the fees of opening. The 1 that an address nobody has paid yet will keep for itself is counted on its own. Without it, whoever sends exactly what we ask for ends a hair short of letting the first one in. */
const FOR_OPENING = 1n;
const MOST_FOR_SETUP = 60n * COIN;

const bank = keypair("bank");
const atBank = queue();
export type House = {
  address: string;
  /** what the house can spend, in the network's own coin */
  has: number;
  /** what is still missing before it can open */
  needs: number;
  step: "looking" | "waiting" | "setting up" | "open";
};
let house: House = { address: bank.publicKey(), has: 0, needs: 0, step: "looking" };
export const theHouse = () => house;
const coins = (n: bigint) => Number(n) / Number(COIN);

const marketCode = () => ({ code: sha256(wasmOf("market")) });
/** The one contract of ours: it turns dollars into euros. */
async function setUpMarket() {
  if (!(await isUp(marketCode()))) await atBank(() => housekeep(bank, [Operation.uploadContractWasm({ wasm: wasmOf("market") })], [], MOST_FOR_SETUP));
  if (!(await isUp({ contract: MARKET_AT }))) await atBank(() => housekeep(bank, [Operation.createCustomContract({
    address: new Address(bank.publicKey()), wasmHash: marketCode().code, salt: MARKET_SALT, constructorArgs: [struct({
      dollar: addr(net.dollar.contract), euro: addr(net.euro.contract), venue: addr(REAL ? VENUE : net.desk), oracle: addr(net.oracle),
      max_below_bps: u32(MARKET.mostBelowBps), max_age: u64(MARKET.maxAge),
    })],
  })], [], MOST_FOR_SETUP));
}

/** Practice only: a coin of our own that stands for euros, a desk full of it, and a place where savings earn. */
async function setUpPractice() {
  const at = new Address(bank.publicKey()), full = units(1_000_000), config = struct({
    owner: addr(bank.publicKey()), dollar: addr(net.dollar.contract), euro: addr(net.euro.contract), oracle: addr(net.oracle), spread_bps: u32(20), max_age: u64(900),
  });
  if (!(await isUp({ contract: net.euro.contract }))) await atBank(() => housekeep(bank, [Operation.createStellarAssetContract({ asset: EURO })]));
  const code = wasmOf("practiceDesk");
  if (!(await isUp({ code: sha256(code) }))) await atBank(() => housekeep(bank, [Operation.uploadContractWasm({ wasm: code })]));
  if (!(await isUp({ contract: net.desk }))) await atBank(() => housekeep(bank, [Operation.createCustomContract({
    address: at, wasmHash: sha256(code), salt: DESK_SALT, constructorArgs: [config],
  })]));
  // whoever issues a coin makes more of it by sending it
  if ((await balanceOf(net.euro.contract, net.desk)) < full / 10n) await atBank(() => housekeep(bank, [giveBack(bank.publicKey(), full)]));
  const pool = wasmOf("practicePool");
  if (!(await isUp({ code: sha256(pool) }))) await atBank(() => housekeep(bank, [Operation.uploadContractWasm({ wasm: pool })]));
  if (!(await isUp({ contract: net.pool }))) await atBank(() => housekeep(bank, [Operation.createCustomContract({
    address: at, wasmHash: sha256(pool), salt: POOL_SALT, constructorArgs: [addr(net.dollar.contract)],
  })]));
  // the interest is paid out of this. Without it everybody still gets back what they put in
  if ((await balanceOf(net.dollar.contract, net.pool)) < units(50)) await practiceDollars(net.pool, 200).catch((e) => console.warn(`pocketpenny: practice interest: ${(e as Error).message}`));
}

/** Looks at what is there and does what is missing. Every step can be done again. */
async function setUp(): Promise<boolean> {
  const noMarket = EUROS && !(await isUp(marketCode()));
  const quiet = (await Promise.all(channels.map(async (k) => ((await exists(k.publicKey())) ? [] : [k])))).flat();
  if (!REAL && !(await exists(bank.publicKey()))) await friendbot(bank.publicKey());

  const has = await spendable(bank.publicKey()), isThere = await exists(bank.publicKey());
  const costs = (noMarket ? FOR_THE_MARKET : 0n) + BigInt(quiet.length) * FOR_A_CHANNEL;
  const needs = costs ? (costs + FOR_OPENING + TO_BEGIN + (isThere ? 0n : 1n)) * COIN - has : 0n;
  house = { ...house, has: coins(has), needs: needs > 0n ? Math.ceil(coins(needs)) : 0, step: needs > 0n ? "waiting" : "setting up" };
  if (needs > 0n) return false;

  if (!REAL) await setUpPractice();
  if (EUROS) await setUpMarket();
  if (quiet.length) await atBank(() => housekeep(bank, quiet.map((k) => Operation.createAccount({ destination: k.publicKey(), startingBalance: `${FOR_A_CHANNEL}` }))));
  house = { ...house, has: coins(await spendable(bank.publicKey())), needs: 0, step: "open" };
  return true;
}

const DAY = 86_400_000;
/** The market refuses to trade without a fresh public price, and that price is paid for until a day somebody has to keep an eye on. */
async function mindThePrice() {
  const days = Math.floor(((await priceEnds()) - Date.now()) / DAY);
  if (days < 21) console.warn(`pocketpenny: the public euro price is paid for until ${days < 0 ? "a day that has passed" : `${days} days from now`}. Without it nobody can be paid in euros. Dollars go on.`);
}

/** The network only keeps code and contracts that somebody pays for, however much they are used. One that falls asleep
    takes every payment down with it, so there is always at least this much ahead. The shared ones are used by many others,
    and any of them may pay for the next month first, so we wait until it is up to us. */
const DAYS_AHEAD = 14, A_MONTH = 30;
/** Far more than a month of the dearest one, and less than it costs to wake it. */
const MOST_FOR_A_MONTH = 60n * COIN;
async function stayAwake() {
  const all: Up[] = [{ code: Buffer.from(net.account, "hex") }];
  for (const contract of [net.passkeyVerifier, net.keyVerifier, net.spendingLimit]) all.push({ contract }, { code: await codeOf(contract) });
  if (EUROS) all.push(marketCode(), { contract: MARKET_AT });
  if (!REAL) all.push({ code: sha256(wasmOf("practiceDesk")) }, { contract: net.desk }, { code: sha256(wasmOf("practicePool")) }, { contract: net.pool });
  let least = Infinity;
  for (const what of all) {
    let days = await daysAwake(what);
    if (days < DAYS_AHEAD) try {
      await atBank(() => keepAwake(bank, what, DAYS_AHEAD + A_MONTH, MOST_FOR_A_MONTH));
      days = await daysAwake(what);
    } catch (e) { console.warn(`pocketpenny: paying for another month: ${(e as Error).message}`); }
    least = Math.min(least, days);
  }
  if (least < DAYS_AHEAD) console.warn(`pocketpenny: in ${least} days nobody can pay anymore, because the contracts it takes fall asleep. Send XLM to ${house.address}. It is tried again every day.`);
}

/** What the house can spend this minute. */
async function count(): Promise<bigint> {
  const has = await spendable(bank.publicKey());
  house = { ...house, has: coins(has) };
  return has;
}
/** Keeps the accounts that send payments from running dry. */
async function tend() {
  const [has, ...sending] = await Promise.all([count(), ...channels.map((k) => spendable(k.publicKey()))]);
  if (!seatsLeft().anybody) console.warn(`pocketpenny: ${house.has} XLM left in the house, at ${house.address}. Nobody new can come in until there is more.`);
  // they run out at about the same time, so when there is not enough for all of them, some get theirs
  const dry = channels.filter((_, i) => sending[i] < NEARLY_OUT).slice(0, Math.max(0, Number((has - 1n) / (FOR_A_CHANNEL * COIN))));
  if (dry.length)
    await atBank(() => housekeep(bank, dry.map((k) => Operation.payment({ destination: k.publicKey(), asset: Asset.native(), amount: `${FOR_A_CHANNEL}` }))));
}

let opening: Promise<void> | undefined;
/** Starts as soon as the house has been filled, and goes on looking after it. */
export function openHouse(): Promise<void> {
  const look = () => tend().catch((e) => console.warn(`pocketpenny: looking after the house: ${(e as Error).message}`));
  return (opening ??= (async () => {
    let said = "";
    for (;;) {
      try { if (await setUp()) break; }
      catch (e) { console.warn(`pocketpenny: opening the house: ${(e as Error).message}`); }
      const now = house.step === "waiting" ? `pocketpenny: closed until ${house.needs} more XLM come to ${house.address}` : "";
      if (now && now !== said) console.log(said = now);
      await pause(20_000);
    }
    // it may have been away for a while, and what they had left would not last until the next look
    await look();
    console.log(`pocketpenny: open, with ${house.has} XLM in the house`);
    const mind = () => {
      if (EUROS) void mindThePrice().catch((e) => console.warn(`pocketpenny: asking how long the price goes on: ${(e as Error).message}`));
      void stayAwake().catch((e) => console.warn(`pocketpenny: asking how long the contracts stay awake: ${(e as Error).message}`));
    };
    mind();
    setInterval(mind, DAY).unref();
    setInterval(look, 10 * 60_000).unref();
    // people are at the door, so more is noticed soon after it comes
    setInterval(() => { if (!seatsLeft().anybody) void count().catch(() => {}); }, 20_000).unref();
  })());
}

// ---------- accounts ----------

/** An account grows from its owner's passkey, so whoever still has that finds it again, even if we lose our list. */
export const saltFor = (credentialId: string) => sha256(Buffer.from(`pennywise account ${credentialId}`)).toString("hex");
export const addressFor = (salt: string) => contractAddress(net.passphrase, bank.publicKey(), Buffer.from(salt, "hex"));
/** How many more fit. It is counted again before anything is spent. */
export const seatsLeft = (): Seats => (house.step === "open" ? seatsFor(house.has) : NO_SEATS);
/** Just started, and still looking at what is there. That takes seconds, and is not the same as being full. */
export const almostOpen = () => house.step === "looking" || house.step === "setting up";
/** Asked in the bank's queue, right before spending, so two people at once cannot both have the last of it. */
async function mustHave(what: keyof Seats) {
  if (!seatsFor(coins(await count()))[what]) throw new Refused("not enough in the house", []);
}
/** After it was spent, so that the next one is not promised what is gone. */
const countAgain = () => void count().catch(() => {});

/** An account whose only owner is this passkey. Nobody else, us included, can ever take that over.
    Asking again with the same salt finds the same account. `begin` is what they signed when they came in.
    `alone`: our key may not help with it, so they approve every payment themselves until they pick a limit. */
export async function openFor(owner: Key, salt: string, begin?: string): Promise<Wallet & { alone?: true }> {
  const account = await retry("opening an account", 180, () => atBank(async () => {
    const { op, address } = openAccount(bank.publicKey(), Buffer.from(salt, "hex"), owner);
    const theirs = await ownerOf(address);
    if (!theirs) { await mustHave("owed"); await housekeep(bank, [op]); countAgain(); }
    else if (Buffer.compare(theirs.publicKey, owner.publicKey)) throw new Refused("that account has another owner", []);
    return address;
  }), (e) => e instanceof Refused);
  return { account, salt, ...(begin && !(await letUsHelp(account, begin)) ? { alone: true as const } : {}) };
}
/** Puts what they signed on the network: up to the daily limit, our key may send their dollars. It is good for some minutes, and only then is no a no. */
async function letUsHelp(account: string, begin: string): Promise<boolean> {
  const { entry, until } = readBegin(begin);
  for (let no = 0; ; await pause(2_000)) try {
    // where the network is comes first: what is not there after the last moment never will be
    const now = await network.ledger();
    if (await helped(account)) return true;
    if (now > until || no > 5) return false;
    await withChannel((channel) => carryOut({ entry, until }, channel));
  } catch (e) {
    // a server that has not heard of the new account yet says no as well
    if (e instanceof Refused) no++;
    console.warn(`pocketpenny: setting a first limit: ${(e as Error).message}`);
  }
}

/** The contracts every account is opened with. An account never forgets them, so a server with others cannot pay from it. */
export const builtOn = () => [net.passkeyVerifier, net.keyVerifier, net.spendingLimit].join(" ");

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

/** Whether somebody's own money can go to an address they typed: "never" when it is no address of a person, "not yet" when it is not ready for that coin,
    "memo" when it would arrive without anybody knowing whose it is.
    Only ordinary addresses. A payment to a contract that expects none is gone for good, and so is one to whoever issued the coin. */
export async function mayGo(account: string, to: string, coin?: "EUR"): Promise<MayGo> {
  if (!StrKey.isValidEd25519PublicKey(to) || to === net.dollar.issuer || to === net.euro.issuer) return "never";
  const [ready, memo] = await Promise.all([canReceive({ account }, to, coin), needsMemo(to)]);
  return memo ? "memo" : ready ? "yes" : "not yet";
}
export type MayGo = "yes" | "not yet" | "never" | "memo";

// ---------- today's rate ----------

/** Asked for a larger amount than most, and shaved a little, so that what we promise is what they get, or more. */
const ASKED_FOR = units(20_000), PROMISED = REAL ? 997n : 1_000n;
let rate = { micros: 0, at: 0 };
let reading: Promise<void> | undefined;
const FRESH_FOR = 120_000;
export async function marketNow(): Promise<{ rateMicros: number; fresh: boolean }> {
  // nothing is promised in euros, so no rate is ever too old
  if (!EUROS) return { rateMicros: 0, fresh: true };
  const age = () => Date.now() - rate.at;
  if (age() > 20_000) {
    const next = (reading ??= wayToEuros(ASKED_FOR)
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
    await mustHave("doors");
    await housekeep(bank, [
      Operation.beginSponsoringFutureReserves({ sponsoredId: at }),
      Operation.createAccount({ destination: at, startingBalance: "0" }),
      Operation.changeTrust({ asset: DOLLAR, source: at }),
      Operation.endSponsoringFutureReserves({ source: at }),
    ], [door]);
    countAgain();
  }), (e) => e instanceof Refused);
  return at;
}

/** The door somebody has already, when all we know is who they are. */
export async function doorFor(salt: string): Promise<string | undefined> {
  const at = doorOf(salt).publicKey();
  return (await exists(at)) ? at : undefined;
}

/** Each time costs the house a little, however much it is, so dust waits for more. How often it is done in a day has an end too. */
export const LEAST_IN: Cents = 5;
/** What was carried in, and what is left there of the network's own coin, in its smallest part. */
export type Carried = { cents: Cents; own: number };
const carrying = new Map<string, Promise<Carried>>();
/** Carries whatever dollars are at a door to its owner's account, and says how much that was. All of it goes or none does,
    so doing it twice can only find an empty door. */
export function carryIn({ account, salt }: Wallet): Promise<Carried> {
  const now = carrying.get(salt) ?? (async () => {
    const door = doorOf(salt), { dollars, own } = await lyingAt(door.publicKey()), left = Number(own);
    if (toCents(dollars) < LEAST_IN) return { cents: 0, own: left };
    await withChannel((channel) => housekeep(channel, [
      Operation.invokeContractFunction({
        contract: net.dollar.contract, function: "transfer", args: [addr(door.publicKey()), addr(account), i128(dollars)], source: door.publicKey(),
      }),
    ], [door]));
    return { cents: toCents(dollars), own: left };
  })().finally(() => carrying.delete(salt));
  carrying.set(salt, now);
  return now;
}

/** What the network's own coin comes to in dollars on the open market right now. */
export const worth = async (own: number): Promise<Cents> => toCents((await dollarsFor(BigInt(own))).dollars);
/** How far the price may slip between what they saw and what they get, in hundredths of a percent. */
const SLIPS = 100n;
/** Swaps the network's own coin at a door for dollars, which land at the same door: as much of it as they saw, and what came in since waits.
    It gets them the dollars they saw, and what the market says right now, less one percent at the most, or nothing happens.
    Undefined: it is not what they saw anymore. */
export async function swapAt({ salt }: { salt: string }, much: number, seen: Cents): Promise<Cents | undefined> {
  const door = doorOf(salt), at = door.publicKey(), own = BigInt(much), nearly = (u: bigint) => (u * (10_000n - SLIPS)) / 10_000n;
  if (!own || (await lyingAt(at)).own < own) return undefined;
  const { dollars, path } = await dollarsFor(own);
  if (!dollars || dollars < nearly(units(seen))) return undefined;
  await withChannel((channel) => housekeep(channel, [
    Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: written7(own), destination: at, destAsset: DOLLAR, destMin: written7(nearly(dollars)), path, source: at }),
  ], [door]));
  return toCents(dollars);
}
