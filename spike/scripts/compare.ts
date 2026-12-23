// The roads not taken, tried for real so the choice rests on something.
import { Asset, Operation, TransactionBuilder, contract } from "@stellar/stellar-sdk";
import {
  CIRCLE_EURC, USDC, addr, balance, call, classic, dollarsTo, eurcId, exact, helperSigner, horizon, i128, key, need, passkeySigner, passphrase,
  read, reason, refused, remember, report, run, server, show, submitClassic, tokenCall, usd, usdcId,
} from "../lib.ts";

const maker = key("MAKER"), sponsor = key("SPONSOR"), helper = key("HELPER");
const leoG = key("LEO_CLASSIC"), mayaG = key("MAYA_CLASSIC");
const leo = need("leo_id"), maya = need("maya_id"), desk = need("desk_id");
const line = (label: string, r: { ok: boolean; hash: string; seconds: string; codes?: any }) =>
  console.log(`${r.ok ? "OK    " : "FAILED"} ${label}\n       tx ${r.hash}  ${r.seconds}s${r.codes ? "  " + JSON.stringify(r.codes) : ""}`);

console.log("--- A. a classic account and the order book\n");
if (!(await horizon.loadAccount(leoG.publicKey()).catch(() => null))) {
  await classic(sponsor, [leoG, mayaG].flatMap((k) => [
    Operation.createAccount({ destination: k.publicKey(), startingBalance: "5" }),
    ...[USDC, CIRCLE_EURC].map((asset) => Operation.changeTrust({ asset, source: k.publicKey() })),
  ]), [sponsor, leoG, mayaG]);
  // Penny's key becomes a co-signer strong enough to pay. Changing signers needs Leo's own key (weight 2).
  await classic(leoG, [Operation.setOptions({
    signer: { ed25519PublicKey: helper.publicKey(), weight: 1 }, masterWeight: 2, lowThreshold: 1, medThreshold: 1, highThreshold: 2,
  })]);
}
await classic(maker, [Operation.payment({ destination: leoG.publicKey(), asset: USDC, amount: "100" })]);

const amount = usd("18.5");
if ((await balance(eurcId, maker.publicKey())) < amount) {
  if ((await balance(eurcId, desk)) < amount) throw new Error('the desk needs 18.5 EURC: run "npm run return" or "npm run euros"');
  const r = report(`maker takes ${show(amount)} EURC out of the desk`, await run(
    call(desk, "desk", "withdraw", { token: eurcId, to: maker.publicKey(), amount }), { payer: maker }));
  remember("withdraw_tx", r.hash);
}

// Somebody bids over the odds for euros on this book. An offer at the fair price
// is bought by them at once, so ours has to sit just above their bid.
const { bids } = await horizon.orderbook(CIRCLE_EURC, USDC).call();
const fair = Number((await read(call(desk, "desk", "quote", { dollars_in: usd(1) }))).price) / 1e14;
const price = Math.max(fair * 1.002, Number(bids[0]?.price ?? 0) * 1.001).toFixed(5);
console.log(`fair price ${fair}, best bid ${bids[0]?.price ?? "none"}, so our offer is ${price}`);
const offer = await classic(maker, [Operation.manageSellOffer({ selling: CIRCLE_EURC, buying: USDC, amount: exact(amount), price })]);
line(`maker offers ${show(amount)} EURC at ${price} USDC`, offer);
if (!offer.ok) process.exit(1);

const inner = new TransactionBuilder(await horizon.loadAccount(leoG.publicKey()), { fee: "100", networkPassphrase: passphrase })
  .addOperation(Operation.pathPaymentStrictSend({
    sendAsset: USDC, sendAmount: "20", destination: mayaG.publicKey(), destAsset: CIRCLE_EURC, destMin: (19.9 / Number(price)).toFixed(7),
  })).setTimeout(60).build();
inner.sign(helper);
const bump = TransactionBuilder.buildFeeBumpTransaction(sponsor, "200", inner, passphrase);
bump.sign(sponsor);
const paid = await submitClassic(bump);
line("path payment: $20 in, euros out, Penny's key signs, sponsor pays the fee", paid);
if (paid.ok) {
  remember("classic_path_tx", paid.hash);
  const { fee_charged } = await horizon.transactions().transaction(paid.hash).call();
  console.log(`       fee ${exact(BigInt(fee_charged))} XLM, Maya has ${show(await balance(eurcId, mayaG.publicKey()))} EURC`);
}

const big = await classic(leoG, [Operation.payment({ destination: maker.publicKey(), asset: USDC, amount: "60" })], [helper]);
line("Penny's key then sends $60 more. Nothing stops it: a classic account has no spending limit", big);
remember("classic_no_limit_tx", big.hash);

// Take the offer down and put the euros back.
for (const o of (await horizon.offers().forAccount(maker.publicKey()).call()).records) {
  await classic(maker, [Operation.manageSellOffer({ selling: CIRCLE_EURC, buying: USDC, amount: "0", price: "1", offerId: o.id })]);
}
const left = await balance(eurcId, mayaG.publicKey());
if (left > 0n) await classic(mayaG, [Operation.payment({ destination: maker.publicKey(), asset: CIRCLE_EURC, amount: exact(left) })]);
const loose = await balance(eurcId, maker.publicKey());
if (loose > 0n) report(`euros back in the desk (${show(loose)})`, await run(tokenCall(eurcId, "transfer", addr(maker.publicKey()), addr(desk), i128(loose)), { payer: maker }));

console.log("\n--- B. the smart account through Soroswap\n");
const ROUTER = "CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD";
const PAIR = "CDA3ZNR4KV2PDF7L7H2XBEOSFGUXUAAAJ2IKLNUSSOGOF33Z4YWMJPXI";
const soroswap = contract.Spec.fromWasm(await server.getContractWasmByContractId(ROUTER));
const router = (fn: string, args: object) => Operation.invokeContractFunction({ contract: ROUTER, function: fn, args: soroswap.funcArgsToScVals(fn, args) });
const reserves = await read(Operation.invokeContractFunction({ contract: PAIR, function: "get_reserves", args: [] }));
const out = await read(router("router_get_amounts_out", { amount_in: usd(20), path: [usdcId, eurcId] }));
console.log(`pool holds ${show(reserves[0])} USDC and ${show(reserves[1])} EURC, so $20 buys ${show((out.value ?? out)[1])} EURC`);
await refused(10, "one call that takes from Leo and pays Maya", run(router("swap_exact_tokens_for_tokens", {
  amount_in: usd(20), amount_out_min: 0n, path: [usdcId, eurcId], to: maya, deadline: BigInt(Math.floor(Date.now() / 1000) + 120),
}), { account: leo, approval: { signer: passkeySigner(need("webauthn_verifier_id")), rules: [0, 0] } }));

console.log("\n--- C. the smart account through another team's exchange contract\n");
const EXCHANGE = "CA657TOFFYC7TLZ5C3G6SBEGYJNQMX6MA6VCN2YTSMKN4UIQWZYKGTR5";
const spec = contract.Spec.fromWasm(await server.getContractWasmByContractId(EXCHANGE));
try {
  const r = report("$2 from Leo to Maya in euros, one transaction, Leo's passkey", await run(Operation.invokeContractFunction({
    contract: EXCHANGE, function: "transfer_with_swap", args: spec.funcArgsToScVals("transfer_with_swap", {
      sender: leo, recipient: maya, source: usdcId, target: eurcId, amount_in: usd(2), min_amount_out: usd("1.8"), deadline: BigInt(Math.floor(Date.now() / 1000) + 120),
    }),
  }), { account: leo, approval: { signer: passkeySigner(need("webauthn_verifier_id")), rules: [0, 0] }, within: [dollarsTo(EXCHANGE, leo, usd(2))] }));
  remember("other_exchange_tx", r.hash);
} catch (e) { console.log(`did not work: ${reason(e)}`); }
