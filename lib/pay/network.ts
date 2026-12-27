/* The network we are on, and the contracts we use on it.

   What holds and guards people's money is there already: OpenZeppelin's account, the two
   that check keys, and the one that keeps the daily limit, put up by the Stellar
   Development Foundation for anybody to use. Nobody can change those, us included, and only
   somebody's own passkey can give their account other code. They are named in the two network
   files. contracts/shared has a copy, the tests that try to break it, and how to build the same again.

   Savings earn at Blend, whose lending pool nobody here runs either (docs.blend.capital).

   Our own are only for euros, and for practice. They are put up from contracts/wasm the first
   time the server starts, so their addresses follow from our secret and nobody has to copy
   them anywhere. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Address, Asset, xdr } from "@stellar/stellar-sdk";
import { REAL } from "../mode.ts";
import { keypair } from "./keys.ts";
import main from "./network.main.json" with { type: "json" };
import practice from "./network.practice.json" with { type: "json" };
import { sha256 } from "./signing.ts";

type Coin = { code: string; issuer: string; contract: string };
export type Net = {
  passphrase: string; rpc: string; horizon: string; dollar: Coin; euro: Coin;
  /** the contract that turns dollars into euros: the open market, or our own small stock where there is none */
  desk: string;
  /** where savings earn: Blend's own lending pool, or ours that does as if where money is for practice */
  pool: string;
  /** the ones that were there before us. `account` is code: everybody gets an account of their own from it */
  spendingLimit: string; passkeyVerifier: string; keyVerifier: string; account: string;
  /** the public EUR/USD price */
  oracle: string;
};

/** The address a contract gets when `deployer` puts it up with this salt. */
export function contractAddress(passphrase: string, deployer: string, salt: Uint8Array) {
  const id = sha256(xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
    networkId: sha256(Buffer.from(passphrase)),
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
      new xdr.ContractIdPreimageFromAddress({ address: new Address(deployer).toScAddress(), salt: Buffer.from(salt) })),
  })).toXdr());
  return Address.contract(id).toString();
}

const FILES = { market: "market", practiceDesk: "desk", practicePool: "pool" } as const;
export const wasmOf = (part: keyof typeof FILES) => readFileSync(join(process.cwd(), "contracts/wasm", `${FILES[part]}.wasm`));
/** What the market is told once, when it is put up: a payment may land at most 1% under the public price, and that price may be an hour old. */
export const MARKET = { mostBelowBps: 100, maxAge: 3_600 };
/** Changed, or told something else, a contract gets a new address, because the old one cannot change. */
const saltOf = (part: keyof typeof FILES, told = "") => sha256(Buffer.from(`pennywise ${part} ${sha256(wasmOf(part)).toString("hex")}${told}`));

/** Practice has a desk and euros of its own, as many as it likes, and a place where savings earn. */
export const DESK_SALT = saltOf("practiceDesk");

const on = REAL ? main : practice, bank = keypair("bank").publicKey();
const euro = REAL ? main.euro : { code: "EURC", issuer: bank, contract: new Asset("EURC", bank).contractId(on.passphrase) };
const practiceDesk = contractAddress(on.passphrase, bank, DESK_SALT);
export const POOL_SALT = saltOf("practicePool", ` ${practice.dollar.contract}`);
export const MARKET_SALT = saltOf("market", ` ${[on.dollar.contract, euro.contract, REAL ? main.venue : practiceDesk, on.oracle, MARKET.mostBelowBps, MARKET.maxAge].join(" ")}`);
export const MARKET_AT = contractAddress(on.passphrase, bank, MARKET_SALT);
export const net: Net = {
  passphrase: on.passphrase, rpc: on.rpc, horizon: on.horizon, dollar: on.dollar, euro, oracle: on.oracle,
  desk: REAL ? MARKET_AT : practiceDesk, pool: REAL ? main.pool : contractAddress(on.passphrase, bank, POOL_SALT), ...on.shared,
};
/** Where dollars are traded, and who knows the way. Only on the real network. */
export const { venue: VENUE, routes: ROUTES } = main;
