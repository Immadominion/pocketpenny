// Looks every result up again: each transaction on Horizon, each contract's code against the local build.
import { horizon, server, sha256, state } from "../lib.ts";

let bad = 0;
const row = (ok: boolean, text: string) => { if (!ok) bad++; console.log(`${ok ? "ok " : "BAD"} ${text}`); };

for (const [name, hash] of Object.entries(state).filter(([k]) => k.endsWith("_tx"))) {
  const tx = await horizon.transactions().transaction(hash).call();
  const shouldFail = name.endsWith("_failed_tx");
  row(tx.successful !== shouldFail, `${tx.successful ? "success" : "failed "} ${hash} ${name}`);
}
for (const [name, id] of Object.entries(state).filter(([k]) => k.endsWith("_id"))) {
  const onChain = sha256(await server.getContractWasmByContractId(id)).toString("hex");
  row(onChain === state[`${name}_wasm`], `${id} ${name} runs ${onChain}`);
}
process.exitCode = bad ? 1 : 0;
