// The desk owner takes euros out: npm run withdraw -- <address> <amount>
import { balance, call, eurcId, key, need, remember, report, run, show, usd } from "../lib.ts";

const [to, amount] = process.argv.slice(2);
if (!to || !amount) throw new Error("usage: npm run withdraw -- <address> <amount>");
const desk = need("desk_id");
const r = report(`${amount} EURC to ${to}`, await run(call(desk, "desk", "withdraw", { token: eurcId, to, amount: usd(amount) }), { payer: key("MAKER") }));
remember("withdraw_tx", r.hash);
console.log(`desk holds ${show(await balance(eurcId, desk))} EURC`);
