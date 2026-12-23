// Leo said yes: $20 leaves his account and lands with Maya as euros, in one transaction.
import { balance, call, dollarsTo, eurcId, helperSigner, need, read, remember, report, run, show, usd, usdcId } from "../lib.ts";

const leo = need("leo_id"), maya = need("maya_id"), desk = need("desk_id");
const amount = usd(process.argv[2] ?? 20);

const quote = await read(call(desk, "desk", "quote", { dollars_in: amount }));
const least = (quote.euros_out * 995n) / 1000n; // half a percent of room for the rate to move
console.log(`Penny says: send Maya $${show(amount)}? She gets about €${show(quote.euros_out)}.`);

const before = { leo: await balance(usdcId, leo), maya: await balance(eurcId, maya) };
const r = report("Leo pays Maya, approved by Penny's key only", await run(
  call(desk, "desk", "pay", { from: leo, to: maya, dollars_in: amount, min_euros_out: least }),
  { account: leo, approval: { signer: helperSigner(need("ed25519_verifier_id")), rules: [2, 1] }, within: [dollarsTo(desk, leo, amount)] },
));
remember("pay_tx", r.hash);
const spent = await read(call(need("spending_limit_id"), "spending_limit", "get_spending_limit_data", { context_rule_id: 1, smart_account: leo }));
console.log(`Leo   ${show(before.leo)} -> ${show(await balance(usdcId, leo))} USDC`);
console.log(`Maya  ${show(before.maya)} -> ${show(await balance(eurcId, maya))} EURC`);
console.log(`Counted against today's limit: $${show(spent.cached_total_spent)} of $${show(spent.spending_limit)}`);
