/* The network this Penny is on, and where our own contracts are on it.

   The test site uses contracts that were put there once. A Penny with real people
   puts up her own the first time she starts, from the files in contracts/wasm, so
   their addresses follow from her secret and nobody has to copy them anywhere. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Address, Asset, xdr } from "@stellar/stellar-sdk";
import { MEMBERS, REAL } from "../mode.ts";
import { keypair } from "./keys.ts";
import main from "./network.main.json" with { type: "json" };
import test from "./network.json" with { type: "json" };
import { sha256 } from "./signing.ts";

type Coin = { code: string; issuer: string; contract: string };
export type Net = {
  passphrase: string; rpc: string; horizon: string; dollar: Coin; euro: Coin;
  /** the contract that turns dollars into euros: the open market, or our own small stock where there is none */
  desk: string;
  spendingLimit: string; passkeyVerifier: string; keyVerifier: string; accountWasm: string;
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

const PARTS = { passkeyVerifier: "webauthn_verifier", keyVerifier: "ed25519_verifier", spendingLimit: "spending_limit", market: "market", account: "account" } as const;
export type Part = keyof typeof PARTS;
export const wasmOf = (part: Part) => readFileSync(join(process.cwd(), "contracts/wasm", `${PARTS[part]}.wasm`));
/** What the market is told once, when it is put up: a payment may land at most 1% under the public price, and that price may be an hour old. */
export const MARKET = { mostBelowBps: 100, maxAge: 3_600 };
/** A contract that is changed, or told something else, gets a new address, because the old one cannot change. */
const saltOf = (part: Part, told = "") => sha256(Buffer.from(`penny ${part} ${sha256(wasmOf(part)).toString("hex")}${told}`));

/** Practice has a desk and euros of its own, as many as it likes. The try-out's few euros are for visitors. */
export const PRACTICE_DESK = { salt: sha256(Buffer.from("penny practice desk")), code: "e0242f1de42d6a812f41c5298b4a24fa068fc8c79b85bf0981715e33bd572534" };

/** What each of our contracts is put up with. Empty on the test site, which has its own already. */
export const SALTS: Partial<Record<Part, Buffer>> = {};
function ours(): Net {
  const on = REAL ? main : test, bank = keypair("bank").publicKey();
  const play = { code: "EURC", issuer: bank, contract: new Asset("EURC", bank).contractId(test.passphrase) };
  const euro = REAL ? on.euro : play, practice = contractAddress(on.passphrase, bank, PRACTICE_DESK.salt);
  const told = ` ${[on.dollar.contract, euro.contract, REAL ? main.venue : practice, on.oracle, MARKET.mostBelowBps, MARKET.maxAge].join(" ")}`;
  for (const part of Object.keys(PARTS) as Part[]) SALTS[part] = saltOf(part, part === "market" ? told : "");
  const at = (part: Part) => contractAddress(on.passphrase, bank, SALTS[part]!);
  return {
    passphrase: on.passphrase, rpc: on.rpc, horizon: on.horizon, dollar: on.dollar, euro, oracle: on.oracle,
    desk: REAL ? at("market") : practice,
    spendingLimit: at("spendingLimit"), passkeyVerifier: at("passkeyVerifier"), keyVerifier: at("keyVerifier"),
    accountWasm: sha256(wasmOf("account")).toString("hex"),
  };
}
export const net: Net = MEMBERS ? ours() : test;
/** Where dollars are traded, and who knows the way. Only on the real network. */
export const { venue: VENUE, routes: ROUTES } = main;
