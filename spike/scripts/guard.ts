// Someone stole Penny's server key. What can they do to Leo's account?
import { Keypair } from "@stellar/stellar-sdk";
import {
  Refused, addr, balance, call, dollarsTo, eurcId, helperSigner, i128, need, passkeySigner, prepare, read, refused, remember, report,
  run, runRefused, server, show, spec, tokenCall, u32, usd, usdcId,
} from "../lib.ts";

const leo = need("leo_id"), maya = need("maya_id"), desk = need("desk_id"), policy = need("spending_limit_id");
const thief = Keypair.random().publicKey();
const helper = helperSigner(need("ed25519_verifier_id")), owner = passkeySigner(need("webauthn_verifier_id"));
const as = (signer: typeof helper, ...rules: number[]) => ({ account: leo, approval: { signer, rules } });

const rule = await read(call(leo, "account", "get_context_rule", { context_rule_id: 1 }));
const spent = async () => (await read(call(policy, "spending_limit", "get_spending_limit_data", { context_rule_id: 1, smart_account: leo })));
const thiefSigner = { tag: "External", values: [need("ed25519_verifier_id"), Keypair.random().rawPublicKey()] };

// The rule goes back to the contract exactly as the contract returned it.
const setLimit = (n: number) => {
  const fn = spec("spending_limit").funcArgsToScVals("set_spending_limit", {
    spending_limit: usd(n), smart_account: leo,
    context_rule: {
      ...rule,
      context_type: { tag: rule.context_type[0], values: rule.context_type.slice(1) },
      signers: rule.signers.map((s: any[]) => ({ tag: s[0], values: s.slice(1) })),
      valid_until: rule.valid_until ?? undefined,
    },
  });
  return tokenCall(policy, "set_spending_limit", ...fn);
};
const addSigner = (id: number) => call(leo, "account", "add_signer", { context_rule_id: id, signer: thiefSigner });
const pay = (dollars: number, to = maya) => call(desk, "desk", "pay", { from: leo, to, dollars_in: usd(dollars), min_euros_out: 1n });

const paying = (dollars: number, ...rules: number[]) => ({ ...as(helper, ...rules), within: [dollarsTo(desk, leo, usd(dollars))] });

console.log("--- the stolen key alone\n");
const left = usd(50) - (await spent()).cached_total_spent;
for (const id of [0, 1, 2]) await refused(3002, `raise the limit to $5000, claiming rule ${id}`, prepare(setLimit(5000), as(helper, id)));
for (const id of [0, 1, 2]) await refused(3002, `add a signer to the owner rule, claiming rule ${id}`, prepare(addSigner(0), as(helper, id)));
await refused(3002, "add a rule of its own", prepare(call(leo, "account", "add_context_rule", {
  context_type: { tag: "Default", values: undefined }, name: "mine", valid_until: undefined, signers: [thiefSigner], policies: new Map(),
}), as(helper, 1)));
await refused(3002, "remove the limit from the rule", prepare(call(leo, "account", "remove_policy", { context_rule_id: 1, policy_id: rule.policy_ids[0] }), as(helper, 1)));
await refused(3223, "allow someone else to spend (approve)", prepare(tokenCall(usdcId, "approve", addr(leo), addr(maya), i128(usd(100)), u32((await server.getLatestLedger()).sequence + 1000)), as(helper, 1)));
await refused(3002, "pay in euros but check the dollars under the desk rule", prepare(pay(1), paying(1, 2, 2)));
await refused(3002, "pay in euros but check the dollars under the owner rule", prepare(pay(1), paying(1, 2, 0)));
await refused(3002, "move Maya's euros (her account has the same three rules)", prepare(
  tokenCall(eurcId, "transfer", addr(maya), addr(leo), i128(1n)), { ...as(helper, 1), account: maya }));
await refused(3221, `send $${show(left + 1n)} straight to someone, past the $${show(left)} left`, prepare(tokenCall(usdcId, "transfer", addr(leo), addr(maya), i128(left + 1n)), as(helper, 1)));
if (left > 0n) {
  await prepare(tokenCall(usdcId, "transfer", addr(leo), addr(maya), i128(left)), as(helper, 1));
  console.log(`ALLOWED send the $${show(left)} left today to anyone (dry run only, not sent)`);
}

console.log("\n--- the same, on the ledger\n");
for (const [name, op] of [["raise_limit_failed_tx", setLimit(5000)], ["add_signer_failed_tx", addSigner(0)]] as const) {
  const r = report(name === "raise_limit_failed_tx" ? "Penny's key raises the limit" : "Penny's key adds a signer",
    await runRefused(op, await prepare(op, as(owner, 0)), as(helper, 0)));
  if (r.ok) throw new Error("it worked, and it must not");
  remember(name, r.hash);
}

console.log("\n--- Leo's passkey\n");
remember("raise_limit_tx", report("raises the limit to $75", await run(setLimit(75), as(owner, 0))).hash);
console.log(`       limit is now $${show((await spent()).spending_limit)}`);
report("puts it back to $50", await run(setLimit(50), as(owner, 0)));

const now = (await server.getLatestLedger()).sequence;
const until = (ledger?: number) => call(leo, "account", "update_context_rule_valid_until", { context_rule_id: 1, valid_until: ledger });
remember("freeze_tx", report("switches Penny off", await run(until(now + 3), as(owner, 0))).hash);
while ((await server.getLatestLedger()).sequence <= now + 4) await new Promise((r) => setTimeout(r, 1000));
await refused(3002, "Penny's key, $1, while switched off", prepare(pay(1), paying(1, 2, 1)));
remember("unfreeze_tx", report("switches Penny on again", await run(until(undefined), as(owner, 0))).hash);
await prepare(pay(1), paying(1, 2, 1));
console.log(`       Penny can pay again, and today's count survived: $${show((await spent()).cached_total_spent)}`);
