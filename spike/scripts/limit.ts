// The daily limit, on chain: Penny's key is stopped at $50, Leo's passkey is not.
import { balance, call, dollarsTo, eurcId, helperSigner, need, passkeySigner, prepare, read, refused, remember, report, run, runRefused, show, usd, usdcId } from "../lib.ts";

const leo = need("leo_id"), maya = need("maya_id"), desk = need("desk_id");
const helper = (dollars: bigint) => ({ account: leo, approval: { signer: helperSigner(need("ed25519_verifier_id")), rules: [2, 1] }, within: [dollarsTo(desk, leo, dollars)] });
const passkey = (dollars: bigint) => ({ account: leo, approval: { signer: passkeySigner(need("webauthn_verifier_id")), rules: [0, 0] }, within: [dollarsTo(desk, leo, dollars)] });

const quoted = async (dollars: bigint) => (await read(call(desk, "desk", "quote", { dollars_in: dollars }))).euros_out * 995n / 1000n;
const pay = async (dollars: bigint) => call(desk, "desk", "pay", { from: leo, to: maya, dollars_in: dollars, min_euros_out: await quoted(dollars) });
const spent = async (): Promise<bigint> =>
  (await read(call(need("spending_limit_id"), "spending_limit", "get_spending_limit_data", { context_rule_id: 1, smart_account: leo }))).cached_total_spent;

const left = usd(50) - (await spent());
const over = left + 1n > usd(20) ? left + usd(1) : usd(20);
console.log(`Spent today by Penny: $${show(await spent())}. Left: $${show(left)}. Trying $${show(over)}.\n`);

await refused(3221, `Penny's key alone: $${show(over)}`, prepare(await pay(over), helper(over)));

if (left > usd(1)) {
  const r = report("the same refusal, on the ledger", await runRefused(await pay(over), await prepare(await pay(usd(1)), helper(usd(1))), helper(over)));
  if (r.ok) throw new Error("the limit did not hold");
  remember("over_limit_failed_tx", r.hash);
}

const before = await balance(usdcId, leo);
const r = report(`Leo's passkey: $${show(over)}`, await run(await pay(over), passkey(over)));
remember("passkey_tx", r.hash);
console.log(`Leo   ${show(before)} -> ${show(await balance(usdcId, leo))} USDC`);
console.log(`Maya  ${show(await balance(eurcId, maya))} EURC`);
console.log(`Penny's own count is unchanged: $${show(await spent())}`);
