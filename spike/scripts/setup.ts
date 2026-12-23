// Builds the whole stage on testnet from nothing. Safe to run again: it skips what exists.
import { Address, Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import {
  CIRCLE_EURC, DAILY_LIMIT, DAY_IN_LEDGERS, MAX_PRICE_AGE, REFLECTOR, SPREAD_BPS, USDC,
  balance, call, classic, eurcId, helperSigner, horizon, key, need, newSalt, passkeySigner, remember, report, run,
  sha256, show, spec, state, tokenCall, addr, i128, usd, usdcId, wasm,
} from "../lib.ts";

const sponsor = key("SPONSOR"); // pays every fee
const maker = key("MAKER"); //     owns the desk and its euros

async function fund(kp: Keypair) {
  try { await horizon.loadAccount(kp.publicKey()); }
  catch { await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`); await horizon.loadAccount(kp.publicKey()); }
}

async function trust(kp: Keypair, assets: Asset[]) {
  const have = await horizon.loadAccount(kp.publicKey());
  const missing = assets.filter((a) => !have.balances.some((b: any) => b.asset_code === a.code && b.asset_issuer === a.issuer));
  if (missing.length) await classic(kp, missing.map((asset) => Operation.changeTrust({ asset })));
}

async function upload(name: string) {
  const code = wasm(name);
  const hash = sha256(code).toString("hex");
  if (state[`wasm_${name}`] !== hash) {
    report(`upload ${name} (${code.length} bytes) ${hash}`, await run(Operation.uploadContractWasm({ wasm: code })));
    remember(`wasm_${name}`, hash);
  }
  return hash;
}

async function deploy(as: string, name: string, args?: object) {
  const hash = await upload(name);
  if (state[as] && state[`${as}_wasm`] === hash) return state[as];
  const r = report(`deploy ${as}`, await run(Operation.createCustomContract({
    address: new Address(sponsor.publicKey()),
    wasmHash: Buffer.from(hash, "hex"),
    salt: newSalt(),
    constructorArgs: args ? spec(name).funcArgsToScVals("__constructor", args) : [],
  })));
  remember(as, r.value);
  remember(`${as}_wasm`, hash);
  remember(`${as}_tx`, r.hash);
  console.log(`       ${as} = ${r.value}`);
  return r.value as string;
}

for (const [name, kp] of Object.entries({ sponsor, maker })) {
  await fund(kp);
  remember(name, kp.publicKey());
}
remember("helper", key("HELPER").publicKey());

// Dollars: bought with friendbot XLM from the public USDC/XLM pool.
await trust(maker, [USDC, CIRCLE_EURC]);
if ((await balance(usdcId, maker.publicKey())) < usd(200)) {
  const r = await classic(maker, [Operation.pathPaymentStrictReceive({
    sendAsset: Asset.native(), sendMax: "2000", destination: maker.publicKey(), destAsset: USDC, destAmount: "400",
  })]);
  console.log(`${r.ok ? "OK    " : "FAILED"} buy 400 USDC with XLM\n       tx ${r.hash}`);
  remember("buy_usdc_tx", r.hash);
}

const passkeys = await deploy("webauthn_verifier_id", "webauthn_verifier");
const ed25519 = await deploy("ed25519_verifier_id", "ed25519_verifier");
const limit = await deploy("spending_limit_id", "spending_limit");
const desk = await deploy("desk_id", "desk", {
  config: { owner: maker.publicKey(), dollar: usdcId, euro: eurcId, oracle: REFLECTOR, spread_bps: SPREAD_BPS, max_age: MAX_PRICE_AGE },
});

const allowance = {
  dollar: usdcId, desk, limit_policy: limit, daily_limit: DAILY_LIMIT, period_ledgers: DAY_IN_LEDGERS, valid_until: undefined,
};
const helper = helperSigner(ed25519).native;
const leo = await deploy("leo_id", "account", { owner: passkeySigner(passkeys).native, helper, allowance });
await deploy("maya_id", "account", { owner: passkeySigner(passkeys, "MAYA").native, helper, allowance });

// Leo starts with 200 dollars.
const have = await balance(usdcId, leo);
if (have < usd(150)) {
  report("give Leo dollars", await run(tokenCall(usdcId, "transfer", addr(maker.publicKey()), addr(leo), i128(usd(200) - have)), { payer: maker }));
}

console.log(`\nLeo   ${leo}  ${show(await balance(usdcId, leo))} USDC`);
console.log(`Maya  ${need("maya_id")}  ${show(await balance(eurcId, need("maya_id")))} EURC`);
console.log(`Desk  ${desk}  ${show(await balance(eurcId, desk))} EURC`);
