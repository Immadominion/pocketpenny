/* The network itself. Nothing outside lib/pay knows it exists. */

import {
  Account, Address, Asset, Horizon, Keypair, Operation, TransactionBuilder, rpc, scValToNative, xdr, type Transaction,
} from "@stellar/stellar-sdk";
import type { Found, Network, Ticket } from "./courier.ts";
import net from "./network.json" with { type: "json" };
import {
  APPROVAL_LEDGERS, addr, assertion, call, checkFee, draftApproval, i128, ledgerNow, list, rawSignature, sha256, signedMark, signerValue,
  struct, symbol, u32, withApproval, type Agreed, type Key,
} from "./signing.ts";

const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const HORIZON_URL = process.env.STELLAR_HORIZON_URL || "https://horizon-testnet.stellar.org";
const local = (url: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(url);

const server = new rpc.Server(RPC_URL, { allowHttp: local(RPC_URL), timeout: 15_000 });
const horizon = new Horizon.Server(HORIZON_URL, { allowHttp: local(HORIZON_URL) });

export const DOLLAR = new Asset(net.dollar.code, net.dollar.issuer);
export const EURO = new Asset(net.euro.code, net.euro.issuer);
export { net };

/** The network or a contract said no before anything was sent. `codes` are the contract's own numbers. */
export class Refused extends Error {
  codes: number[];
  constructor(message: string, codes: number[]) { super(message); this.codes = codes; }
}
export const REASON = { overLimit: 3221, stalePrice: 4, belowMinimum: 5, outOfEuros: 6 } as const;

function within<T>(ms: number, p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("took too long")), ms); })]).finally(() => clearTimeout(timer));
}

async function horizonJson(path: string): Promise<any | null> {
  const r = await fetch(`${HORIZON_URL}${path}`, { signal: AbortSignal.timeout(8_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`horizon ${r.status}`);
  return r.json();
}

// ---------- looking ----------

export const network: Network = {
  async submit({ envelope }) {
    const tx = TransactionBuilder.fromXdr(envelope, net.passphrase);
    try {
      const { status } = await within(8_000, server.sendTransaction(tx));
      if (status === "TRY_AGAIN_LATER") throw new Error("busy");
      return status === "ERROR" ? "rejected" : "taken";
    } catch (e) {
      // the other door in
      await within(8_000, horizon.submitAsyncTransaction(tx)).catch(() => { throw e; });
      return "taken";
    }
  },
  async look(hash) {
    return fromRpc(await within(8_000, server.getTransaction(hash)));
  },
  async lookEverywhere(hash) {
    const [a, b] = await Promise.allSettled([this.look(hash), horizonJson(`/transactions/${hash}`)]);
    if (a.status === "fulfilled" && a.value.status !== "unknown") return a.value;
    if (b.status === "fulfilled" && b.value) return { status: b.value.successful ? "landed" : "failed" };
    if (a.status === "rejected" || b.status === "rejected") throw new Error("a server did not answer");
    return { status: "unknown" };
  },
  async moneyLeft({ before, until }) {
    if (!before) return false;
    if ((await balanceOf(net.dollar.contract, before.account)) < before.dollars) return true;
    // the account can also be paid, which would hide what left it, so the transfers themselves are looked at
    return carriedBySomeone(before.payment, before.account, until);
  },
  async ledger() {
    const [a, b] = await Promise.all([within(8_000, server.getLatestLedger()), horizonJson("/ledgers?order=desc&limit=1")]);
    return ledgerNow(a.sequence, b._embedded.records[0].sequence);
  },
};

/** Whether any transaction that took dollars from this account carried this payment's number. */
async function carriedBySomeone(payment: string, account: string, until: number): Promise<boolean> {
  const sent = [symbol("transfer"), addr(account)].map((t) => t.toXdr("base64"));
  // the approval was made about this long before it ran out, and two servers may be three ledgers apart
  const startLedger = until - APPROVAL_LEDGERS - 3;
  const { oldestLedger } = await within(8_000, server.getHealth());
  // the server was off for a week, and nobody lists transfers that old. The balance was the last word.
  if (startLedger < oldestLedger) return false;
  const { events, latestLedger } = await within(8_000, server.getEvents({
    startLedger, endLedger: until + 1, limit: 100, filters: [{ type: "contract", contractIds: [net.dollar.contract], topics: [[...sent, "*", "*"]] }],
  }));
  if (latestLedger <= until) throw new Error("that server is behind");
  const mark = signedMark(payment, until);
  for (const hash of new Set(events.map((e) => e.txHash))) {
    const tx = await within(8_000, server.getTransaction(hash));
    if (tx.status !== "SUCCESS") throw new Error("a transfer without its transaction");
    if (Buffer.from(tx.envelopeXdr.toXdr()).includes(mark)) return true;
  }
  return false;
}

function fromRpc(r: rpc.Api.GetTransactionResponse): Found {
  if (r.status === "FAILED") return { status: "failed" };
  if (r.status !== "SUCCESS") return { status: "unknown" };
  const value = r.returnValue ? scValToNative(r.returnValue) : undefined;
  return { status: "landed", euros: typeof value === "bigint" ? value : undefined };
}

// ---------- building ----------

async function build(source: string, ops: xdr.Operation[]) {
  const account = await within(15_000, server.getAccount(source));
  const b = new TransactionBuilder(account, { fee: "10000", networkPassphrase: net.passphrase });
  ops.forEach((op) => b.addOperation(op));
  return b.setTimeout(60).build();
}

async function withResources(tx: Transaction): Promise<Transaction> {
  const sim = await within(15_000, server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) throw new Refused(sim.error.split("\n")[0], contractErrors(sim));
  return rpc.assembleTransaction(tx, sim).build() as Transaction;
}

function contractErrors(sim: rpc.Api.SimulateTransactionErrorResponse): number[] {
  const topics = sim.events.flatMap((e) => (e.event.body as unknown as { v0: { topics: xdr.ScVal[] } }).v0.topics);
  const codes = topics.map((t) => scValToNative(t)).filter((t) => t?.type === "contract").map((t) => t.code as number);
  return codes.length ? [...new Set(codes)] : [...sim.error.matchAll(/Error\(Contract, #(\d+)\)/g)].map((m) => Number(m[1])).slice(0, 1);
}

function seal(tx: Transaction, signers: Keypair[], until = Infinity): Ticket {
  checkFee(tx.fee);
  signers.forEach((s) => tx.sign(s));
  return { hash: Buffer.from(tx.hash()).toString("hex"), envelope: tx.toEnvelope().toXdr("base64"), until };
}

/** An approval for exactly this call, good for about a minute, not signed yet. */
export async function askFor(agreed: Agreed, paymentId: string) {
  const until = (await network.ledger()) + APPROVAL_LEDGERS;
  return draftApproval(agreed, paymentId, until, net.passphrase);
}

/** Puts the approval on the call and has the network check it. Nothing is sent yet. */
export async function prepare(agreed: Agreed, { entry, until }: Approval, channel: Keypair): Promise<Ticket> {
  const tx = await withResources(await build(channel.publicKey(), [withApproval(agreed.op, [entry])]));
  return seal(tx, [channel], until);
}

/** A signed approval and the last ledger it is good in. */
export type Approval = { entry: xdr.SorobanAuthorizationEntry; until: number };

/** Our own housekeeping, approved by whoever sends it. It gives up when its minute is over. */
export async function housekeep(source: Keypair, ops: xdr.Operation[], signers: Keypair[] = []): Promise<string> {
  const contractCall = ops.length === 1 && ops[0].body.type === "invokeHostFunction";
  const tx = await build(source.publicKey(), ops);
  const ticket = seal(contractCall ? await withResources(tx) : tx, [source, ...signers]);
  const deadline = Date.now() + 70_000;
  await network.submit(ticket).then((r) => { if (r === "rejected") throw new Error("housekeeping was refused"); });
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 500));
    const found = await network.look(ticket.hash).catch((): Found => ({ status: "unknown" }));
    if (found.status === "landed") return ticket.hash;
    if (found.status === "failed") throw new Error(`housekeeping failed: ${ticket.hash}`);
  }
  throw new Error(`housekeeping was lost: ${ticket.hash}`);
}

// ---------- reading ----------

/** Any well-formed account will do to ask a question; nothing is charged. */
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
export async function readContract(op: xdr.Operation) {
  const tx = new TransactionBuilder(new Account(NOBODY, "0"), { fee: "100", networkPassphrase: net.passphrase }).addOperation(op).setTimeout(30).build();
  const sim = await within(15_000, server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) throw new Refused(sim.error.split("\n")[0], contractErrors(sim));
  return scValToNative(sim.result!.retval);
}
export const balanceOf = (token: string, who: string): Promise<bigint> => readContract(call(token, "balance", addr(who)));
export const quote = async (dollars: bigint): Promise<bigint> => (await readContract(call(net.desk, "quote", i128(dollars)))).euros_out;

export const exists = async (account: string) => (await horizonJson(`/accounts/${account}`)) != null;
export async function friendbot(account: string) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${account}`, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok && r.status !== 400) throw new Error(`friendbot ${r.status}`);
}

// ---------- calls ----------

/** Both coins count in ten-millionths: one cent is 100,000. */
export const units = (cents: number) => BigInt(cents) * 100_000n;
export const toCents = (u: bigint) => Number(u / 100_000n);

/** Dollars from a smart account to someone, as dollars. */
export function sendDollars(from: string, to: string, dollars: bigint, byFace: boolean): Agreed {
  return { account: from, op: call(net.dollar.contract, "transfer", addr(from), addr(to), i128(dollars)), rules: byFace ? [FACE_RULE] : [1] };
}
/** Dollars from a smart account that land as euros, in one step or not at all. */
export function sendEuros(from: string, to: string, dollars: bigint, atLeast: bigint, byFace: boolean): Agreed {
  return {
    account: from,
    op: call(net.desk, "pay", addr(from), addr(to), i128(dollars), i128(atLeast)),
    within: [call(net.dollar.contract, "transfer", addr(from), addr(net.desk), i128(dollars))],
    rules: byFace ? [FACE_RULE, FACE_RULE] : [2, 1],
  };
}
export const giveBack = (from: string, euros: bigint) => call(net.euro.contract, "transfer", addr(from), addr(net.desk), i128(euros));

/** The visitor's own passkey becomes a second owner of their account. Rules count from 0, and three are there at the start. */
export const FACE_RULE = 3;
export function addPasskey(account: string, key: Key): Agreed {
  const nothing = xdr.ScVal.scvVoid();
  return {
    account,
    op: call(account, "add_context_rule", list([symbol("Default")]), xdr.ScVal.scvString("face"), nothing, list([signerValue(key)]), xdr.ScVal.scvMap([])),
    rules: [0],
  };
}
/** Whether that passkey is an owner already. */
export async function hasPasskey(account: string, key: Key): Promise<boolean> {
  try {
    const rule: { signers: unknown[][] } = await readContract(call(account, "get_context_rule", u32(FACE_RULE)));
    return rule.signers.some((s) => s.some((part) => part instanceof Uint8Array && Buffer.compare(part, key.publicKey) === 0));
  } catch (e) {
    if (e instanceof Refused) return false; // no such rule yet
    throw e;
  }
}

/** A new account with its three rules: the owner, Penny for dollars up to the limit, Penny at the desk. */
export function openAccount(deployer: string, salt: Uint8Array, owner: Key, penny: Key, dailyLimit: bigint) {
  const allowance = struct({
    dollar: addr(net.dollar.contract), desk: addr(net.desk), limit_policy: addr(net.spendingLimit),
    daily_limit: i128(dailyLimit), period_ledgers: u32(17_280), valid_until: xdr.ScVal.scvVoid(),
  });
  const op = Operation.createCustomContract({
    address: new Address(deployer), wasmHash: Buffer.from(net.accountWasm, "hex"), salt: Buffer.from(salt),
    constructorArgs: [signerValue(owner), signerValue(penny), allowance],
  });
  const id = sha256(xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
    networkId: sha256(Buffer.from(net.passphrase)),
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
      new xdr.ContractIdPreimageFromAddress({ address: new Address(deployer).toScAddress(), salt: Buffer.from(salt) })),
  })).toXdr());
  return { op, address: Address.contract(id).toString() };
}

/** What the visitor's browser hands back, checked by the network against the passkey they added. */
export function faceSignature(a: { authenticatorData: string; clientDataJSON: string; signature: string }): Uint8Array {
  const from = (s: string) => Buffer.from(s, "base64url");
  return assertion({ authenticatorData: from(a.authenticatorData), clientData: from(a.clientDataJSON), signature: rawSignature(from(a.signature)) });
}
