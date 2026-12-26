/* What a key agrees to sign.

   The network never tells us what to approve. We write the approval ourselves:
   this call, these amounts, these people, until this moment, once. */

import { createHash, createPublicKey, verify } from "node:crypto";
import {
  Address, Operation, buildAuthorizationEntryPreimage, nativeToScVal, xdr,
} from "@stellar/stellar-sdk";

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest();

// ---------- values the contracts understand ----------

export const addr = (a: string) => new Address(a).toScVal();
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
export const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
export const u64 = (n: number) => nativeToScVal(n, { type: "u64" });
export const symbol = (s: string) => xdr.ScVal.scvSymbol(s);
export const bytes = (b: Uint8Array) => xdr.ScVal.scvBytes(b);
export const list = (v: xdr.ScVal[]) => xdr.ScVal.scvVec(v);
/** A contract struct: a map with symbol keys in alphabetical order. */
export const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.keys(fields).sort().map((k) => new xdr.ScMapEntry({ key: symbol(k), val: fields[k] })));

export const call = (contract: string, fn: string, ...args: xdr.ScVal[]) =>
  Operation.invokeContractFunction({ contract, function: fn, args });

// ---------- who signs ----------

/** A key as the account knows it: the contract that checks it, and its public half. */
export type Key = { verifier: string; publicKey: Uint8Array; /** the account's rule for it. The key an account was opened with has the first */ rule?: number };
/** Signs 32 bytes. A passkey answers with a whole WebAuthn assertion. */
export type Signer = Key & { sign(digest: Uint8Array): Uint8Array | Promise<Uint8Array> };

export const signerValue = (k: Key) => list([symbol("External"), addr(k.verifier), bytes(k.publicKey)]);

/** What a passkey produced, in the form the passkey contract reads. */
export const assertion = (a: { authenticatorData: Uint8Array; clientData: Uint8Array; signature: Uint8Array }) =>
  struct({ authenticator_data: bytes(a.authenticatorData), client_data: bytes(a.clientData), signature: bytes(a.signature) }).toXdr();

const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const big = (b: Uint8Array) => BigInt(`0x${Buffer.from(b).toString("hex") || "0"}`);
const word = (n: bigint) => Buffer.from(n.toString(16).padStart(64, "0"), "hex");

/** Browsers give a P-256 signature as DER. The network wants r and s side by side, with the smaller s. */
export function rawSignature(der: Uint8Array): Uint8Array {
  if (der[0] !== 0x30 || der[1] !== der.length - 2 || der[2] !== 0x02) throw new Error("not a signature");
  const rEnd = 4 + der[3];
  if (der[rEnd] !== 0x02 || rEnd + 2 + der[rEnd + 1] !== der.length) throw new Error("not a signature");
  const r = big(der.subarray(4, rEnd)), s = big(der.subarray(rEnd + 2));
  if (r <= 0n || r >= N || s <= 0n || s >= N) throw new Error("not a signature");
  return Buffer.concat([word(r), word(s > N / 2n ? N - s : s)]);
}

const BEFORE_THE_KEY = Buffer.from("3059301306072a8648ce3d020106082a8648ce3d030107034200", "hex");
/** The network keeps only the key itself. This is the same key the way a browser writes it. */
export const written = (publicKey: Uint8Array) => Buffer.concat([BEFORE_THE_KEY, publicKey]);
/** Whether this passkey signed exactly that, after its owner was there (1) and showed it was them (4).
    The network checks this too. Asked here first, a wrong one is turned down before anybody else sees it. */
export function signedWith(publicKey: Uint8Array, challenge: string, a: { authenticatorData: Uint8Array; clientData: Uint8Array; der: Uint8Array }): boolean {
  try {
    const said = JSON.parse(Buffer.from(a.clientData).toString("utf8"));
    if (said.type !== "webauthn.get" || said.challenge !== challenge || a.authenticatorData.length < 37 || (a.authenticatorData[32] & 5) !== 5) return false;
    const key = createPublicKey({ key: written(publicKey), format: "der", type: "spki" });
    return verify("sha256", Buffer.concat([a.authenticatorData, sha256(a.clientData)]), key, a.der);
  } catch { return false; }
}

// ---------- the approval ----------

export type Agreed = {
  /** the smart account the money leaves */
  account: string;
  op: xdr.Operation;
  /** every call `op` makes in the account's name */
  within?: xdr.Operation[];
  /** the account rule each call is checked under, outer call first */
  rules: number[];
};

/** One call as it appears in an approval, with the calls it makes in the approver's name. */
function covers(op: xdr.Operation, within: xdr.Operation[] = []): xdr.SorobanAuthorizedInvocation {
  if (op.body.type !== "invokeHostFunction" || op.body.invokeHostFunctionOp.hostFunction.type !== "hostFunctionTypeInvokeContract")
    throw new Error("not a contract call");
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(op.body.invokeHostFunctionOp.hostFunction.invokeContract),
    subInvocations: within.map((inner) => covers(inner)),
  });
}

/**
 * The lock on repeats. The network keeps this number until the approval runs out
 * and refuses a second approval that carries it. It comes from the payment's own
 * id, so the same payment can never land twice, even if two servers try.
 */
export const onceOnly = (paymentId: string) => sha256(Buffer.from(`pennywise payment ${paymentId}`)).readBigInt64BE(0);

/** What any transaction with this approval in it contains: the number, then the last ledger it is good in. */
export function signedMark(paymentId: string, until: number) {
  const mark = Buffer.alloc(12);
  mark.writeBigInt64BE(onceOnly(paymentId));
  mark.writeUInt32BE(until, 8);
  return mark;
}

/** An approval waiting for its signature, and the 32 bytes to sign. */
export function draftApproval(a: Agreed, paymentId: string, until: number, passphrase: string) {
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(new xdr.SorobanAddressCredentials({
      address: new Address(a.account).toScAddress(),
      nonce: onceOnly(paymentId),
      signatureExpirationLedger: until,
      signature: xdr.ScVal.scvVoid(),
    })),
    rootInvocation: covers(a.op, a.within),
  });
  const payload = sha256(buildAuthorizationEntryPreimage(entry, until, passphrase).toXdr());
  const ruleIds = list(a.rules.map(u32));
  const digest = sha256(struct({ account: addr(a.account), context_rule_ids: ruleIds, signature_payload: bytes(payload) }).toXdr());

  const signedBy = (key: Key, signature: Uint8Array) => {
    if (entry.credentials.type !== "sorobanCredentialsAddressV2") throw new Error("wrong kind of approval");
    const signers = xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: signerValue(key), val: bytes(signature) })]);
    return new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(new xdr.SorobanAddressCredentials({
        address: entry.credentials.addressV2.address,
        nonce: entry.credentials.addressV2.nonce,
        signatureExpirationLedger: until,
        signature: struct({ context_rule_ids: ruleIds, signers }),
      })),
      rootInvocation: entry.rootInvocation,
    });
  };
  return { digest, until, signedBy };
}

/** The account that approved it, and which is asked when it is sent. */
export function whose({ credentials }: xdr.SorobanAuthorizationEntry): string {
  if (credentials.type !== "sorobanCredentialsAddressV2") throw new Error("wrong kind of approval");
  return Address.fromScAddress(credentials.addressV2.address).toString();
}

/** The same call, carrying its approvals. */
export function withApproval(op: xdr.Operation, auth: xdr.SorobanAuthorizationEntry[]) {
  if (op.body.type !== "invokeHostFunction") throw new Error("not a contract call");
  return Operation.invokeHostFunction({ func: op.body.invokeHostFunctionOp.hostFunction, auth });
}

/** The call an approval is for, read back from the approval itself, so what is sent is always what was signed. */
export function opOf(entry: xdr.SorobanAuthorizationEntry) {
  const f = entry.rootInvocation.function;
  if (f.type !== "sorobanAuthorizedFunctionTypeContractFn") throw new Error("not a contract call");
  return Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(f.contractFn), auth: [] });
}

// ---------- numbers we do not take on trust ----------

/** About a minute at five seconds a ledger. */
export const APPROVAL_LEDGERS = 12;

/**
 * One server alone could name a far-off ledger, keep the approval and use it much
 * later, so two have to agree on where the network is now.
 */
export function ledgerNow(rpcSays: number, horizonSays: number) {
  if (!(Math.abs(rpcSays - horizonSays) <= 3)) throw new Error(`servers disagree on the ledger: ${rpcSays} and ${horizonSays}`);
  return Math.min(rpcSays, horizonSays);
}

/** The most our own housekeeping may cost. Opening an account takes about 0.2 XLM. What people approve has a lower one, in cover.ts. */
export const MAX_FEE = 50_000_000n;
export function checkFee(fee: string, most = MAX_FEE) {
  if (BigInt(fee) > most) throw new Error(`asked to pay a fee of ${Number(fee) / 1e7} XLM`);
}
