// Everything the scripts share: keys, state, and one way to sign and send.
import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, sign as nodeSign } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Address, Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder,
  authorizeEntry, contract, nativeToScVal, rpc, scValToNative, xdr,
  type FeeBumpTransaction, type Transaction,
} from "@stellar/stellar-sdk";

export const passphrase = Networks.TESTNET;
export const server = new rpc.Server("https://soroban-testnet.stellar.org");
export const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
/** `KEYSET=fresh npm run all` proves the whole thing from new keys without losing the old ones. */
const KEYSET = process.env.KEYSET ?? "";
const ENV = here("./.env.local");
const STATE = here(KEYSET ? `./state.${KEYSET}.json` : "./state.json");
const WASM = here("../contracts/target/wasm32v1-none/release/");

// ---------- settings ----------

export const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
export const CIRCLE_EURC = new Asset("EURC", "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO");
export const usdcId = USDC.contractId(passphrase);
export const eurcId = CIRCLE_EURC.contractId(passphrase);
/** Reflector's EUR/USD feed on testnet. */
export const REFLECTOR = "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W";
export const DAILY_LIMIT = usd(50);
export const DAY_IN_LEDGERS = 17_280;
export const SPREAD_BPS = 20;
export const MAX_PRICE_AGE = 900n;

/** "20" -> 200000000n. Both tokens use 7 decimals. */
export function usd(n: number | string): bigint {
  const [whole, part = ""] = String(n).split(".");
  return BigInt(whole) * 10_000_000n + BigInt(part.padEnd(7, "0").slice(0, 7));
}
/** The amount as classic operations want it: all seven decimals, nothing rounded. */
export const exact = (n: bigint) => `${n / 10_000_000n}.${String(n % 10_000_000n).padStart(7, "0")}`;
export const show = (n: bigint) => (Number(n) / 1e7).toFixed(4);

// ---------- keys, kept only in .env.local ----------

function readEnv(): Record<string, string> {
  if (!existsSync(ENV)) return {};
  return Object.fromEntries(
    readFileSync(ENV, "utf8").split("\n").filter((l) => l.includes("=")).map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1)];
    }),
  );
}
function secret(plain: string, make: () => string): string {
  const name = KEYSET ? `${KEYSET.toUpperCase()}_${plain}` : plain;
  const found = readEnv()[name];
  if (found) return found;
  const made = make();
  appendFileSync(ENV, `${name}=${made}\n`, { mode: 0o600 });
  return made;
}
/** An ed25519 key, made on first use. */
export const key = (name: string) => Keypair.fromSecret(secret(`${name}_SECRET`, () => Keypair.random().secret()));

// ---------- public results ----------

export type State = Record<string, string>;
export const state: State = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
export function remember(name: string, value: string) {
  state[name] = value;
  writeFileSync(STATE, JSON.stringify(state, null, 2) + "\n");
}
export function need(name: string): string {
  if (!state[name]) throw new Error(`${name} is missing: run "npm run setup" first`);
  return state[name];
}

// ---------- contracts ----------

export const wasm = (name: string) => readFileSync(`${WASM}penny_${name}.wasm`);
export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest();
const specs = new Map<string, contract.Spec>();
export function spec(name: string) {
  if (!specs.has(name)) specs.set(name, contract.Spec.fromWasm(wasm(name)));
  return specs.get(name)!;
}
export const call = (id: string, name: string, fn: string, args: object) =>
  Operation.invokeContractFunction({ contract: id, function: fn, args: spec(name).funcArgsToScVals(fn, args) });
/** A call to a token. `transfer` and `approve` take their amount as i128. */
export const tokenCall = (id: string, fn: string, ...args: xdr.ScVal[]) =>
  Operation.invokeContractFunction({ contract: id, function: fn, args });
export const addr = (a: string) => new Address(a).toScVal();
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
export const u32 = (n: number) => nativeToScVal(n, { type: "u32" });

// ---------- signers ----------

export type Signer = { scVal: xdr.ScVal; native: object; sign(digest: Uint8Array): Uint8Array };

const external = (verifier: string, keyData: Uint8Array) => ({
  native: { tag: "External", values: [verifier, Buffer.from(keyData)] },
  scVal: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), addr(verifier), xdr.ScVal.scvBytes(keyData)]),
});

/** Penny's server key: plain ed25519. */
export function helperSigner(verifier: string, kp = key("HELPER")): Signer {
  return { ...external(verifier, kp.rawPublicKey()), sign: (d) => kp.sign(d) };
}

/**
 * Leo's passkey. The key is made here in Node instead of in a phone, but what it
 * signs is a complete WebAuthn assertion: authenticator data with the "user
 * verified" bit set, client data holding the challenge, and a P-256 signature.
 */
export function passkeySigner(verifier: string, who = "LEO"): Signer {
  const pem = secret(`${who}_PASSKEY_PKCS8`, () =>
    generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"));
  const privateKey = createPrivateKey({ key: Buffer.from(pem, "base64"), format: "der", type: "pkcs8" });
  const jwk = privateKey.export({ format: "jwk" }) as { x: string; y: string };
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]);

  return {
    ...external(verifier, pub),
    sign(digest) {
      const clientData = Buffer.from(JSON.stringify({
        type: "webauthn.get",
        challenge: Buffer.from(digest).toString("base64url"),
        origin: "http://localhost:5210",
        crossOrigin: false,
      }));
      const flags = 0x01 | 0x04; // user present, user verified
      const authenticatorData = Buffer.concat([sha256(Buffer.from("localhost")), Buffer.from([flags]), Buffer.alloc(4)]);
      const raw = nodeSign("sha256", Buffer.concat([authenticatorData, sha256(clientData)]), { key: privateKey, dsaEncoding: "ieee-p1363" });
      // The network only accepts the low-s form of a P-256 signature.
      const n = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
      let s = BigInt("0x" + raw.subarray(32).toString("hex"));
      if (s > n / 2n) s = n - s;
      const signature = Buffer.concat([raw.subarray(0, 32), Buffer.from(s.toString(16).padStart(64, "0"), "hex")]);
      return struct({
        authenticator_data: xdr.ScVal.scvBytes(authenticatorData),
        client_data: xdr.ScVal.scvBytes(clientData),
        signature: xdr.ScVal.scvBytes(signature),
      }).toXdr();
    },
  };
}

/** A contract struct: a map with symbol keys in alphabetical order. */
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.keys(fields).sort().map((k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: fields[k] })));

// ---------- sending ----------

/** Who approves for a smart account, and under which rule each call is checked. */
export type Approval = { signer: Signer; rules: number[] };

export type Sent = {
  ok: boolean; hash: string; ledger: number; feeXlm: string; seconds: string; value?: any; error?: string;
};

/** The network or a contract said no. `codes` are the contract error numbers, first cause first. */
export class Refused extends Error {
  codes: number[];
  constructor(message: string, events: xdr.DiagnosticEvent[] = []) {
    super(message);
    this.codes = contractErrors(events);
    if (!this.codes.length) this.codes = [...message.matchAll(/Error\(Contract, #(\d+)\)/g)].map((m) => Number(m[1])).slice(0, 1);
  }
}

const ERRORS: Record<number, string> = {
  3000: "ContextRuleNotFound", 3002: "UnvalidatedContext", 3003: "ExternalVerificationFailed", 3016: "UnauthorizedSigner",
  3221: "SpendingLimitExceeded", 3223: "NotAllowed",
};
const nameCodes = (codes: number[]) => codes.map((c) => `Error(Contract, #${c})${ERRORS[c] ? ` ${ERRORS[c]}` : ""}`).join(", ");

function contractErrors(events: xdr.DiagnosticEvent[]) {
  const codes = events.flatMap((e) => (e.event.body as any).v0.topics as xdr.ScVal[])
    .map((t) => scValToNative(t)).filter((t) => t?.type === "contract").map((t) => t.code as number);
  return [...new Set(codes)];
}

const ruleIds = (ids: number[]) => xdr.ScVal.scvVec(ids.map(u32));

/** One call as it appears in an approval, with the calls it makes in the approver's name. */
function covers(op: xdr.Operation, within: xdr.Operation[] = []): xdr.SorobanAuthorizedInvocation {
  if (op.body.type !== "invokeHostFunction" || op.body.invokeHostFunctionOp.hostFunction.type !== "hostFunctionTypeInvokeContract") {
    throw new Error("not a contract call");
  }
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(op.body.invokeHostFunctionOp.hostFunction.invokeContract),
    subInvocations: within.map((inner) => covers(inner)),
  });
}

/** Stands for whoever pays the network fee: signing the transaction approves these calls too. */
const PAYER = "payer";

/**
 * The dry run says what needs signing, and the dry run is a stranger's answer: a
 * bad server or contract could slip in a second payment. So the caller names the
 * call and every call inside it, and nothing is signed unless it matches exactly.
 */
export function checkBeforeSigning(entries: xdr.SorobanAuthorizationEntry[], account: string, op: xdr.Operation, within: xdr.Operation[] = []) {
  if (entries.length !== 1) throw new Error(`expected one approval to sign, got ${entries.length}`);
  const { credentials, rootInvocation } = entries[0];
  const who = credentials.type === "sorobanCredentialsSourceAccount" ? PAYER
    : credentials.type === "sorobanCredentialsAddress" ? Address.fromScAddress(credentials.address.address).toString()
    : credentials.type === "sorobanCredentialsAddressV2" ? Address.fromScAddress(credentials.addressV2.address).toString() : undefined;
  if (who !== account) throw new Error("asked to sign for another account");
  if (rootInvocation.toXdr("base64") !== covers(op, within).toXdr("base64")) {
    throw new Error("asked to sign something other than the payment that was agreed");
  }
}

/** Signs one authorization entry the way `stellar-accounts` v0.8.0 checks it. Only `signAll` calls this. */
function approve(entry: xdr.SorobanAuthorizationEntry, account: string, { signer, rules }: Approval, until: number) {
  return authorizeEntry(entry, async (_preimage, payload) => {
    const digest = sha256(struct({
      account: addr(account),
      context_rule_ids: ruleIds(rules),
      signature_payload: xdr.ScVal.scvBytes(payload),
    }).toXdr());
    return {
      signatureScVal: struct({
        context_rule_ids: ruleIds(rules),
        signers: xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: signer.scVal, val: xdr.ScVal.scvBytes(signer.sign(digest)) })]),
      }),
    };
  }, until, passphrase);
}

/**
 * The last ledger an approval is good for, about a minute away. One server alone
 * could name a far-off ledger, keep the approval and use it much later, so two
 * have to agree on where the network is now.
 */
export function approvalEnds(rpcSays: number, horizonSays: number) {
  if (!(Math.abs(rpcSays - horizonSays) <= 3)) throw new Error(`servers disagree on the ledger: ${rpcSays} and ${horizonSays}`);
  return Math.min(rpcSays, horizonSays) + 12;
}

/** The dry run also names the network fee. The dearest honest one so far was 4.1 XLM, for storing a contract. */
export const MAX_FEE = 50_000_000n;
export function checkFee(fee: string) {
  if (BigInt(fee) > MAX_FEE) throw new Error(`asked to pay a fee of ${exact(BigInt(fee))} XLM`);
}

async function signAll(entries: xdr.SorobanAuthorizationEntry[], op: xdr.Operation, account: string, approval: Approval, within?: xdr.Operation[]) {
  checkBeforeSigning(entries, account, op, within);
  const [rpcSays, horizonSays] = await Promise.all([server.getLatestLedger(), horizon.ledgers().order("desc").limit(1).call()]);
  const until = approvalEnds(rpcSays.sequence, horizonSays.records[0].sequence);
  return Promise.all(entries.map((e) => approve(e, account, approval, until)));
}

/** The one thing the desk's `pay` does in the payer's name: move exactly these dollars to the desk. */
export const dollarsTo = (desk: string, from: string, dollars: bigint) => tokenCall(usdcId, "transfer", addr(from), addr(desk), i128(dollars));

type Options = {
  /** Pays the network fee. Leo's account never does. */
  payer?: Keypair;
  /** The smart account whose approval the call needs, and who gives it. */
  account?: string;
  approval?: Approval;
  /** Every call this one makes in the account's name. Anything not listed here is not signed. */
  within?: xdr.Operation[];
};

async function build(op: xdr.Operation, payer: Keypair) {
  return new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: BASE_FEE, networkPassphrase: passphrase })
    .addOperation(op).setTimeout(60).build();
}

/** Dry-runs, signs, dry-runs again with the signatures checked, and returns the final transaction. */
export async function prepare(op: xdr.Operation, o: Options = {}) {
  const payer = o.payer ?? key("SPONSOR");
  let tx = await build(op, payer);
  const first = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(first)) throw new Refused(first.error, first.events);
  if (o.account && o.approval) {
    const auth = await signAll(first.result?.auth ?? [], op, o.account, o.approval, o.within);
    tx = await build(withAuth(op, auth), payer);
    const second = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(second)) throw new Refused(second.error, second.events);
    return rpc.assembleTransaction(tx, second).build() as Transaction;
  }
  const asked = first.result?.auth ?? [];
  const isCall = op.body.type === "invokeHostFunction" && op.body.invokeHostFunctionOp.hostFunction.type === "hostFunctionTypeInvokeContract";
  if (isCall && asked.length) checkBeforeSigning(asked, PAYER, op, o.within);
  return rpc.assembleTransaction(tx, first).build() as Transaction;
}

/**
 * Puts a refusal on the ledger. The dry run would stop it, so this borrows the
 * list of storage it touches from `like`, the same call in a form that passes.
 */
export async function runRefused(op: xdr.Operation, like: Transaction, o: Required<Pick<Options, "account" | "approval">> & Pick<Options, "within">) {
  const payer = key("SPONSOR");
  const first = await server.simulateTransaction(await build(op, payer));
  if (rpc.Api.isSimulationError(first)) throw new Refused(first.error, first.events);
  const auth = await signAll(first.result?.auth ?? [], op, o.account, o.approval, o.within);

  const passing = new SorobanDataBuilder(sorobanData(like));
  const writes = unique([...first.transactionData.getReadWrite(), ...passing.getReadWrite()]);
  const reads = unique([...first.transactionData.getReadOnly(), ...passing.getReadOnly()], writes);
  const data = passing.setFootprint(reads, writes).setResources(20_000_000, 60_000, 20_000).setResourceFee(20_000_000n).build();
  const tx = new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: BASE_FEE, networkPassphrase: passphrase })
    .addOperation(withAuth(op, auth)).setSorobanData(data).setTimeout(60).build();
  const sent = await send(tx, payer);
  // A wrong storage list also fails. Only a contract's own error counts as a refusal.
  if (!sent.ok && !sent.error) throw new Error(`failed for the wrong reason: ${sent.hash}`);
  return sent;
}
function unique(keys: xdr.LedgerKey[], except: xdr.LedgerKey[] = []) {
  const seen = new Set(except.map((k) => k.toXdr("base64")));
  return keys.filter((k) => { const id = k.toXdr("base64"); return !seen.has(id) && seen.add(id); });
}
function sorobanData(tx: Transaction) {
  const ext = (tx.toEnvelope() as any).v1.tx.ext;
  return ext.sorobanData as xdr.SorobanTransactionData;
}

function withAuth(op: xdr.Operation, auth: xdr.SorobanAuthorizationEntry[]) {
  if (op.body.type !== "invokeHostFunction") throw new Error("not a contract call");
  return Operation.invokeHostFunction({ func: op.body.invokeHostFunctionOp.hostFunction, auth });
}

export async function send(tx: Transaction, payer = key("SPONSOR")): Promise<Sent> {
  checkFee(tx.fee);
  tx.sign(payer);
  const t0 = performance.now();
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") throw new Error(`not accepted: ${sent.status} ${JSON.stringify(sent.errorResult ?? "")}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 250 });
  const seconds = ((performance.now() - t0) / 1000).toFixed(1);
  if (done.status === "NOT_FOUND") throw new Error(`lost: ${sent.hash}`);
  const record = await horizonRecord(sent.hash);
  return {
    ok: done.status === "SUCCESS" && record.successful,
    hash: sent.hash,
    ledger: done.ledger,
    feeXlm: (Number(record.fee_charged) / 1e7).toFixed(7),
    seconds,
    value: done.status === "SUCCESS" && done.returnValue ? scValToNative(done.returnValue) : undefined,
    error: done.status === "FAILED" ? nameCodes(contractErrors(done.diagnosticEventsXdr ?? [])) : undefined,
  };
}

async function horizonRecord(hash: string) {
  for (let i = 0; ; i++) {
    try { return await horizon.transactions().transaction(hash).call(); }
    catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 500)); }
  }
}

export async function run(op: xdr.Operation, o: Options = {}) {
  const payer = o.payer ?? key("SPONSOR");
  return send(await prepare(op, { ...o, payer }), payer);
}

/** Reads a contract without sending anything. */
export async function read(op: xdr.Operation) {
  const sim = await server.simulateTransaction(await build(op, key("SPONSOR")));
  if (rpc.Api.isSimulationError(sim)) throw new Refused(sim.error, sim.events);
  return scValToNative(sim.result!.retval);
}

export async function classic(source: Keypair, ops: xdr.Operation[], signers = [source]) {
  const b = new TransactionBuilder(await horizon.loadAccount(source.publicKey()), { fee: "1000", networkPassphrase: passphrase });
  ops.forEach((op) => b.addOperation(op));
  const tx = b.setTimeout(60).build();
  signers.forEach((s) => tx.sign(s));
  return submitClassic(tx);
}
export async function submitClassic(tx: Transaction | FeeBumpTransaction) {
  const t0 = performance.now();
  try {
    const r = await horizon.submitTransaction(tx);
    return { ok: true, hash: r.hash, seconds: ((performance.now() - t0) / 1000).toFixed(1), codes: undefined };
  } catch (e: any) {
    const extras = e.response?.data?.extras;
    if (!extras) throw e;
    return { ok: false, hash: Buffer.from(tx.hash()).toString("hex"), seconds: "", codes: extras.result_codes };
  }
}

export const balance = async (token: string, who: string): Promise<bigint> => read(tokenCall(token, "balance", addr(who)));

/** What went wrong, in one line. */
export const reason = (e: unknown) =>
  e instanceof Refused ? nameCodes(e.codes) || e.message.split("\n")[0] : String((e as Error).message ?? e);

export function report(label: string, r: Sent) {
  console.log(`${r.ok ? "OK    " : "FAILED"} ${label}\n       tx ${r.hash}  ledger ${r.ledger}  fee ${r.feeXlm} XLM  ${r.seconds}s${r.error ? `\n       ${r.error}` : ""}`);
  return r;
}
/** Expects one particular refusal. Fails loudly if the call would have worked, or was stopped by something else. */
export async function refused(code: number, label: string, attempt: Promise<unknown>) {
  try { await attempt; }
  catch (e) {
    if (!(e instanceof Refused)) throw e;
    if (!e.codes.includes(code)) throw new Error(`${label}: expected #${code}, got ${reason(e)}`);
    console.log(`REFUSED ${label}\n       ${reason(e)}`);
    return e.codes;
  }
  throw new Error(`NOT refused: ${label}`);
}
export const newSalt = () => randomBytes(32);
