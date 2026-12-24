/* Copies the piece of the real network a euro payment touches, so `cargo test` in
   contracts/market-fork can run our contract against Aquarius' and Reflector's own code and today's prices.
   It only reads. Nothing is signed or sent.

     node scripts/fork-market.mjs                                                     */

import { writeFileSync } from "node:fs";
import { Account, Address, Keypair, Operation, TransactionBuilder, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";
import net from "../lib/pay/network.main.json" with { type: "json" };

const server = new rpc.Server(process.env.STELLAR_RPC_URL || "https://mainnet.sorobanrpc.com", { timeout: 8_000 });
const DOLLARS = [5, 20, 100, 1_000].map((d) => BigInt(d) * 10_000_000n);
const again = async (fn, tries = 4) => { for (;;) try { return await fn(); } catch (e) { if (!--tries) throw e; } };
const json = (url, init) => again(async () => (await fetch(url, { ...init, signal: AbortSignal.timeout(8_000) })).json());
const call = (contract, fn, ...args) => Operation.invokeContractFunction({ contract, function: fn, args });

const ask = await json(`https://horizon.stellar.org/accounts?asset=${net.euro.code}:${net.euro.issuer}&limit=200`);
const holder = ask._embedded.records.find((a) => a.balances.some((b) => b.asset_code === net.dollar.code && b.asset_issuer === net.dollar.issuer && Number(b.balance) > 1_000));
if (!holder) throw new Error("nobody to ask as");
const who = holder.account_id;

const keys = new Map();
async function touch(op) {
  const tx = new TransactionBuilder(new Account(who, "0"), { fee: "100", networkPassphrase: net.passphrase }).addOperation(op).setTimeout(30).build();
  const sim = await again(() => server.simulateTransaction(tx));
  if (sim.error) throw new Error(sim.error.split("\n")[0]);
  const { readOnly, readWrite } = sim.transactionData.build().resources.footprint;
  for (const k of [...readOnly, ...readWrite]) keys.set(k.toXdr("base64"), k);
}
const eur = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol("EUR")]);
const prices = [call(net.oracle, "base"), call(net.oracle, "decimals"), call(net.oracle, "lastprice", eur)].map(touch);

const routes = await Promise.all(DOLLARS.map(async (amount) => {
  const r = await json(net.routes, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token_in_address: net.dollar.contract, token_out_address: net.euro.contract, amount: Number(amount) }),
  });
  await touch(call(net.venue, "swap_chained", new Address(who).toScVal(), xdr.ScVal.fromXdr(r.swap_chain_xdr, "base64"),
    new Address(net.dollar.contract).toScVal(), nativeToScVal(amount, { type: "u128" }), nativeToScVal(1n, { type: "u128" })));
  return { dollars: `${amount}`, route: r.swap_chain_xdr, says: `${r.amount}` };
}));
await Promise.all(prices);

// whoever we asked as stays out of the file
const theirs = Buffer.from(new Address(who).toScAddress().toXdr()).toString("hex");
const wanted = [...keys.values()].filter((k) => k.type !== "account" && !Buffer.from(k.toXdr()).toString("hex").includes(theirs.slice(-64)));
// the test makes itself some dollars, which asks for the coin's own account
for (const { issuer } of [net.dollar, net.euro])
  wanted.push(xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(issuer).xdrAccountId() })));
const entries = [];
let ledger = 0;
for (let i = 0; i < wanted.length; i += 100) {
  const got = await again(() => server.getLedgerEntries(...wanted.slice(i, i + 100)));
  ledger = got.latestLedger;
  for (const e of got.entries) entries.push([
    e.key.toXdr("base64"),
    new xdr.LedgerEntry({ lastModifiedLedgerSeq: e.lastModifiedLedgerSeq ?? 0, data: e.val, ext: xdr.LedgerEntryExt.v0() }).toXdr("base64"),
    e.liveUntilLedgerSeq ?? null,
  ]);
}
const { protocolVersion } = await again(() => server.getLatestLedger());
const file = new URL("../contracts/market-fork/copy/mainnet.json", import.meta.url);
writeFileSync(file, `${JSON.stringify({
  taken: new Date().toISOString(), protocol: Number(protocolVersion), ledger, timestamp: Math.floor(Date.now() / 1_000),
  dollar: net.dollar.contract, euro: net.euro.contract, venue: net.venue, oracle: net.oracle, routes, entries,
}, null, 1)}\n`);
console.log(`${entries.length} of ${wanted.length} entries at ledger ${ledger}, protocol ${protocolVersion}`);
