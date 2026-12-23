// Finds Circle euros on testnet for the desk to sell.
//
// Circle's own faucet needs a person (it has a bot check). What a script can do
// is buy: another team's public exchange contract sells EURC for USDC at the
// Reflector rate. When it has none left this says so and stops.
import { contract, Operation } from "@stellar/stellar-sdk";
import { addr, balance, eurcId, i128, key, need, read, remember, report, run, server, show, tokenCall, usd, usdcId, reason } from "../lib.ts";

const EXCHANGE = "CA657TOFFYC7TLZ5C3G6SBEGYJNQMX6MA6VCN2YTSMKN4UIQWZYKGTR5"; // not ours, source not published
const want = usd(process.argv[2] ?? 21); // euros the desk should hold
const maker = key("MAKER");
const desk = need("desk_id");

const spec = contract.Spec.fromWasm(await server.getContractWasmByContractId(EXCHANGE));
const exchange = (fn: string, args: object) =>
  Operation.invokeContractFunction({ contract: EXCHANGE, function: fn, args: spec.funcArgsToScVals(fn, args) });

const stock = async () => (await balance(eurcId, desk)) + (await balance(eurcId, maker.publicKey()));
for (const step of ["10", "8", "5", "2"]) {
  while ((await stock()) < want) {
    let quote: { amount_out: bigint };
    try { quote = await read(exchange("quote", { source: usdcId, target: eurcId, amount_in: usd(step) })); }
    catch (e: any) { console.log(`no more at $${step}: ${reason(e)}`); break; }
    const r = report(`buy ${show(quote.amount_out)} EURC for $${step}`, await run(exchange("transfer_with_swap", {
      sender: maker.publicKey(), recipient: maker.publicKey(), source: usdcId, target: eurcId,
      amount_in: usd(step), min_amount_out: (quote.amount_out * 99n) / 100n, deadline: BigInt(Math.floor(Date.now() / 1000) + 120),
    }), { payer: maker }));
    remember("buy_eurc_tx", r.hash);
  }
}

const loose = await balance(eurcId, maker.publicKey());
if (loose > 0n) {
  const r = report(`put ${show(loose)} EURC in the desk`, await run(tokenCall(eurcId, "transfer", addr(maker.publicKey()), addr(desk), i128(loose)), { payer: maker }));
  remember("stock_desk_tx", r.hash);
}
const held = await balance(eurcId, desk);
console.log(`desk holds ${show(held)} EURC`);
if (held < usd(19)) {
  console.log(`\nNot enough for a $20 payment. Send EURC from https://faucet.circle.com (Stellar testnet)\nto the maker ${maker.publicKey()} and run this again.`);
  process.exitCode = 1;
}
