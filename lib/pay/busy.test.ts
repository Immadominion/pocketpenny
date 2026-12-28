import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";

/* What the public server said on 28 December 2026, some hundred times in two hours. */
const FULL = "preflight queue full; retry later";
const NO = "HostError: Error(Contract, #3221)\n\nEvent log (newest first): nothing";
let answers: string[] = [], asked = 0;
const five = xdr.ScVal.scvI128(new xdr.Int128Parts({ hi: 0n, lo: 5n })).toXdr("base64");
const nothing = new SorobanDataBuilder().build().toXdr("base64");
const fake = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => body += d).on("end", () => {
    asked++;
    const error = answers.shift();
    const result = error ? { error, latestLedger: 1 }
      : { latestLedger: 1, minResourceFee: "1", transactionData: nothing, results: [{ auth: [], xdr: five }] };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(body).id, result }));
  });
});
await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
process.env.STELLAR_RPC_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
after(() => fake.close());
const { Refused, balanceOf } = await import("./stellar.ts");
const { net } = await import("./network.ts");
const ask = (...said: string[]) => { answers = said; asked = 0; return balanceOf(net.dollar.contract, net.dollar.contract); };

test("a busy server is asked again", async () => {
  assert.equal(await ask(FULL, FULL), 5n);
  assert.equal(asked, 3);
});

test("one that stays busy did not say no", async () => {
  await assert.rejects(ask(FULL, FULL, FULL, FULL, FULL), (e: Error) => !(e instanceof Refused) && e.message === FULL);
  assert.equal(asked, 4);
});

test("a no is a no, and is not asked twice", async () => {
  await assert.rejects(ask(NO), (e: Error) => e instanceof Refused && e.codes[0] === 3221);
  assert.equal(asked, 1);
});
