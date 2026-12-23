// Test housekeeping: Maya hands her euros back to the desk so the next run has stock.
// Euros are scarce on testnet. Her passkey approves, because Penny's key cannot move euros.
import { addr, balance, eurcId, i128, need, passkeySigner, report, run, show, tokenCall } from "../lib.ts";

const maya = need("maya_id"), desk = need("desk_id");
const held = await balance(eurcId, maya);
if (held > 0n) {
  report(`Maya returns ${show(held)} EURC, approved by her passkey`, await run(
    tokenCall(eurcId, "transfer", addr(maya), addr(desk), i128(held)),
    { account: maya, approval: { signer: passkeySigner(need("webauthn_verifier_id"), "MAYA"), rules: [0] } },
  ));
}
console.log(`desk holds ${show(await balance(eurcId, desk))} EURC`);
