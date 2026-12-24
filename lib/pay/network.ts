/* The network we are on, and where our own contracts are on it.

   They are put up the first time the server starts, from the files in contracts/wasm,
   so their addresses follow from our secret and nobody has to copy them anywhere. */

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

const FILES = { passkeyVerifier: "webauthn_verifier", keyVerifier: "ed25519_verifier", spendingLimit: "spending_limit", market: "market", account: "account", practiceDesk: "desk" } as const;
/** What the real network gets. The desk is only for practice. */
export type Part = Exclude<keyof typeof FILES, "practiceDesk">;
export const wasmOf = (part: keyof typeof FILES) => readFileSync(join(process.cwd(), "contracts/wasm", `${FILES[part]}.wasm`));
/** What the market is told once, when it is put up: a payment may land at most 1% under the public price, and that price may be an hour old. */
export const MARKET = { mostBelowBps: 100, maxAge: 3_600 };
/** A contract that is changed, or told something else, gets a new address, because the old one cannot change. */
const saltOf = (part: keyof typeof FILES, told = "") => sha256(Buffer.from(`pennywise ${part} ${sha256(wasmOf(part)).toString("hex")}${told}`));

/** Practice has a desk and euros of its own, as many as it likes. */
export const DESK_SALT = saltOf("practiceDesk");

/** What each of our contracts is put up with. */
export const SALTS = {} as Record<Part, Buffer>;
function ours(): Net {
  const on = REAL ? main : practice, bank = keypair("bank").publicKey();
  const euro = REAL ? main.euro : { code: "EURC", issuer: bank, contract: new Asset("EURC", bank).contractId(on.passphrase) };
  const practiceDesk = contractAddress(on.passphrase, bank, DESK_SALT);
  const told = ` ${[on.dollar.contract, euro.contract, REAL ? main.venue : practiceDesk, on.oracle, MARKET.mostBelowBps, MARKET.maxAge].join(" ")}`;
  for (const part of ["passkeyVerifier", "keyVerifier", "spendingLimit", "market", "account"] as const) SALTS[part] = saltOf(part, part === "market" ? told : "");
  const at = (part: Part) => contractAddress(on.passphrase, bank, SALTS[part]);
  return {
    passphrase: on.passphrase, rpc: on.rpc, horizon: on.horizon, dollar: on.dollar, euro, oracle: on.oracle,
    desk: REAL ? at("market") : practiceDesk,
    spendingLimit: at("spendingLimit"), passkeyVerifier: at("passkeyVerifier"), keyVerifier: at("keyVerifier"),
    accountWasm: sha256(wasmOf("account")).toString("hex"),
  };
}
export const net: Net = ours();
/** Where dollars are traded, and who knows the way. Only on the real network. */
export const { venue: VENUE, routes: ROUTES } = main;
