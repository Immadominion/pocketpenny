/* The network itself. Nothing outside lib/pay knows it exists. */

import {
  Account, Address, Asset, Horizon, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, rpc, scValToNative, xdr, type Transaction,
} from "@stellar/stellar-sdk";
import { itLeft, type Found, type Network, type Ticket } from "./courier.ts";
import { createCover } from "./cover.ts";
import { contractAddress, net } from "./network.ts";
import {
  APPROVAL_LEDGERS, MAX_FEE, addr, assertion, call, checkFee, draftApproval, i128, ledgerNow, list, opOf, rawSignature, signedMark, signerValue,
  struct, symbol, u32, whose, withApproval, type Agreed, type Key,
} from "./signing.ts";
import { REAL } from "../mode.ts";

const RPC_URL = process.env.STELLAR_RPC_URL?.trim() || net.rpc;
const HORIZON_URL = process.env.STELLAR_HORIZON_URL?.trim() || net.horizon;
const local = (url: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(url);

const server = new rpc.Server(RPC_URL, { allowHttp: local(RPC_URL), timeout: 15_000 });
const horizon = new Horizon.Server(HORIZON_URL, { allowHttp: local(HORIZON_URL) });

export const DOLLAR = new Asset(net.dollar.code, net.dollar.issuer);
export const EURO = new Asset(net.euro.code, net.euro.issuer);

/** The network or a contract said no before anything was sent. `codes` are the contract's own numbers. */
export class Refused extends Error {
  codes: number[];
  constructor(message: string, codes: number[]) { super(message); this.codes = codes; }
}
export const REASON = { overLimit: 3221, noPrice: 3, stalePrice: 4, belowMinimum: 5, outOfEuros: 6, belowPublicPrice: 8 } as const;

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
      const { status, errorResult } = await within(8_000, server.sendTransaction(tx));
      if (status === "TRY_AGAIN_LATER") throw new Error("busy");
      if (status === "ERROR") console.warn(`pocketpenny: the network would not take one of ours: ${errorResult?.result.type ?? "no reason"}`);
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
    const token = before.coin === "EUR" ? net.euro.contract : net.dollar.contract;
    const { listed, latest } = await transfersFrom(before.account, token, until, signedMark(before.payment, until));
    return itLeft(before.dollars, await balanceOf(token, before.account), listed, latest - until < CATCHES_UP);
  },
  async ledger() {
    const [a, b] = await Promise.all([within(8_000, server.getLatestLedger()), horizonJson("/ledgers?order=desc&limit=1")]);
    return ledgerNow(a.sequence, b._embedded.records[0].sequence);
  },
};

/** What left this account in this coin until the approval ran out, and whether it carried this payment's mark.
    It looks back some ten minutes before the approval too: a payment from then may explain a balance that was counted late.
    No list when the server was off for days, because nobody has transfers that old. */
const LOOKS_BACK = 120, A_PAGE = 200;
/** ledgers after which a server that answers has everything, about two minutes */
const CATCHES_UP = 24;
type Transfer = { amount: bigint; mine: boolean };
async function transfersFrom(account: string, token: string, until: number, mark: Buffer): Promise<{ listed?: Transfer[]; latest: number }> {
  const sent = [symbol("transfer"), addr(account)].map((t) => t.toXdr("base64"));
  // the approval was made about this long before it ran out, and two servers may be three ledgers apart
  const signedAt = until - APPROVAL_LEDGERS - 3;
  const { oldestLedger, latestLedger: latest } = await within(8_000, server.getHealth());
  if (signedAt < oldestLedger) return { latest };
  const filters = [{ type: "contract" as const, contractIds: [token], topics: [[...sent, "*", "*"]] }];
  const listed: Transfer[] = [], looked = new Set<string>();
  let page = await within(8_000, server.getEvents({ startLedger: Math.max(oldestLedger + 1, signedAt - LOOKS_BACK), endLedger: until + 1, limit: A_PAGE, filters }));
  if (page.latestLedger <= until) throw new Error("that server is behind");
  for (;;) {
    for (const { txHash, ledger, value } of page.events) {
      if (ledger > until) return { listed, latest };
      const said = scValToNative(value), amount = BigInt(typeof said === "bigint" ? said : said.amount);
      // moving nothing explains nothing, and is no payment
      if (!amount) continue;
      if (ledger >= signedAt && !looked.has(txHash)) {
        looked.add(txHash);
        const tx = await within(8_000, server.getTransaction(txHash));
        if (tx.status !== "SUCCESS") throw new Error("a transfer without its transaction");
        if (Buffer.from(tx.envelopeXdr.toXdr()).includes(mark)) return { listed: [{ amount, mine: true }], latest };
      }
      listed.push({ amount, mine: false });
    }
    if (page.events.length < A_PAGE) return { listed, latest };
    page = await within(8_000, server.getEvents({ cursor: page.cursor, limit: A_PAGE, filters }));
  }
}

function fromRpc(r: rpc.Api.GetTransactionResponse): Found {
  if (r.status === "FAILED") return { status: "failed" };
  if (r.status !== "SUCCESS") return { status: "unknown" };
  const value = r.returnValue ? scValToNative(r.returnValue) : undefined;
  return { status: "landed", euros: typeof value === "bigint" ? value : undefined };
}

// ---------- building ----------

async function build(source: string, ops: xdr.Operation[], about?: xdr.SorobanTransactionData) {
  const account = await within(15_000, server.getAccount(source));
  const b = new TransactionBuilder(account, { fee: "10000", networkPassphrase: net.passphrase });
  if (about) b.setSorobanData(about);
  ops.forEach((op) => b.addOperation(op));
  return b.setTimeout(60).build();
}

/** Has the network try something without sending it. A server with too much to do says so in the same place as a real no.
    That is no answer at all, so it is asked again, and if it stays busy whoever asked hears that and not a no. */
async function tryOut(tx: Transaction) {
  for (let again = 1; ; again++) {
    const sim = await within(15_000, server.simulateTransaction(tx));
    if (!rpc.Api.isSimulationError(sim)) return sim;
    const said = sim.error.split("\n")[0];
    if (!said.startsWith("preflight queue full")) throw new Refused(said, contractErrors(sim));
    if (again > 3) throw new Error(said);
    await new Promise((r) => setTimeout(r, again * 300));
  }
}
const withResources = async (tx: Transaction) => rpc.assembleTransaction(tx, await tryOut(tx)).build() as Transaction;

function contractErrors(sim: rpc.Api.SimulateTransactionErrorResponse): number[] {
  const topics = sim.events.flatMap((e) => (e.event.body as unknown as { v0: { topics: xdr.ScVal[] } }).v0.topics);
  const codes = topics.map((t) => scValToNative(t)).filter((t) => t?.type === "contract").map((t) => t.code as number);
  return codes.length ? [...new Set(codes)] : [...sim.error.matchAll(/Error\(Contract, #(\d+)\)/g)].map((m) => Number(m[1])).slice(0, 1);
}

function seal(tx: Transaction, signers: Keypair[], until = Infinity, most = MAX_FEE): Ticket {
  checkFee(tx.fee, most);
  signers.forEach((s) => tx.sign(s));
  return { hash: Buffer.from(tx.hash()).toString("hex"), envelope: tx.toEnvelope().toXdr("base64"), until };
}

/** An approval for exactly this call, not signed yet, and good until that ledger. */
export const askUntil = (agreed: Agreed, paymentId: string, until: number) => draftApproval(agreed, paymentId, until, net.passphrase);
/** The same, good for about a minute from now. */
export const askFor = async (agreed: Agreed, paymentId: string) => askUntil(agreed, paymentId, (await network.ledger()) + APPROVAL_LEDGERS);

const cover = createCover();
/** Puts the approval on the call it is for and has the network check it. Nothing is sent yet. */
export async function prepare({ entry, until }: Approval, channel: Keypair): Promise<Ticket> {
  const tx = await withResources(await build(channel.publicKey(), [withApproval(opOf(entry), [entry])]));
  if (!cover(whose(entry), BigInt(tx.fee))) throw new Refused(`${Number(tx.fee) / 1e7} XLM is more than we pay for that account`, []);
  return seal(tx, [channel], until);
}
/** Sends something its owner approved that is not a payment, and waits for it. */
export const carryOut = async (approval: Approval, channel: Keypair) => landed(await prepare(approval, channel));

/** A signed approval and the last ledger it is good in. */
export type Approval = { entry: xdr.SorobanAuthorizationEntry; until: number };

/** Our own housekeeping, approved by whoever sends it. It gives up when its minute is over. `most` is the highest fee it may cost. */
export async function housekeep(source: Keypair, ops: xdr.Operation[], signers: Keypair[] = [], most = MAX_FEE, about?: xdr.SorobanTransactionData): Promise<string> {
  const contractCall = !!about || (ops.length === 1 && ops[0].body.type === "invokeHostFunction");
  const tx = await build(source.publicKey(), ops, about);
  return landed(seal(contractCall ? await withResources(tx) : tx, [source, ...signers], undefined, most));
}
async function landed(ticket: Ticket): Promise<string> {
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
export const readContract = async (op: xdr.Operation) => scValToNative((await dryRun(op)).result!.retval);
/** What would come of a call. Nothing is sent, so nobody has to have approved it. */
export async function dryRun(op: xdr.Operation) {
  const tx = new TransactionBuilder(new Account(NOBODY, "0"), { fee: "100", networkPassphrase: net.passphrase }).addOperation(op).setTimeout(30).build();
  return tryOut(tx);
}
export const balanceOf = (token: string, who: string): Promise<bigint> => readContract(call(token, "balance", addr(who)));
export const quote = async (dollars: bigint): Promise<bigint> => (await readContract(call(net.desk, "quote", i128(dollars)))).euros_out;

/** When the public euro price stops, in the network's own time. Somebody has to pay to keep it going. */
export const priceEnds = async (): Promise<number> =>
  Number(await readContract(call(net.oracle, "expires", list([symbol("Other"), symbol("EUR")])))) * 1_000;

export const exists = async (account: string) => (await horizonJson(`/accounts/${account}`)) != null;
/** Whether an address only takes money with a note on it, as exchanges do for the one address all their customers share. */
export async function needsMemo(account: string): Promise<boolean> {
  return !!(await horizonJson(`/accounts/${account}`))?.data?.["config.memo_required"];
}
/** What an ordinary account can spend of the network's own coin. Part of it is always held back, more for each address it stands in for. */
export const spendable = async (account: string): Promise<bigint> => freeOf(await horizonJson(`/accounts/${account}`));
function freeOf(found: any): bigint {
  if (!found) return 0n;
  const native = BigInt(found.balances.find((x: any) => x.asset_type === "native").balance.replace(".", ""));
  const held = BigInt(2 + found.subentry_count + (found.num_sponsoring ?? 0) - (found.num_sponsored ?? 0)) * 5_000_000n;
  return native > held ? native - held : 0n;
}
/** What is at an ordinary address, in one look: dollars, and what it can spend of the network's own coin. */
export async function lyingAt(account: string): Promise<{ dollars: bigint; own: bigint }> {
  const found = await horizonJson(`/accounts/${account}`), usdc = found?.balances.find((x: any) => x.asset_code === net.dollar.code && x.asset_issuer === net.dollar.issuer);
  return { dollars: usdc ? BigInt(usdc.balance.replace(".", "")) : 0n, own: freeOf(found) };
}
/** Seven places after the point, the way the network writes amounts. */
export const written7 = (u: bigint) => `${u / 10_000_000n}.${(u % 10_000_000n).toString().padStart(7, "0")}`;
/** The most dollars the open market gives for that much of the network's own coin right now, and the way there. */
export async function dollarsFor(own: bigint): Promise<{ dollars: bigint; path: Asset[] }> {
  const q = new URLSearchParams({ source_asset_type: "native", source_amount: written7(own), destination_assets: `${net.dollar.code}:${net.dollar.issuer}` });
  const ways = ((await horizonJson(`/paths/strict-send?${q}`))?._embedded.records ?? []).map((r: any) => ({
    dollars: BigInt(r.destination_amount.replace(".", "")), path: r.path.map((a: any) => (a.asset_type === "native" ? Asset.native() : new Asset(a.asset_code, a.asset_issuer))),
  }));
  return ways.reduce((best: any, w: any) => (w.dollars > best.dollars ? w : best), { dollars: 0n, path: [] });
}
export type Up = { contract: string } | { code: Uint8Array };
const keyOf = (what: Up) => ("contract" in what
  ? xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
      contract: new Address(what.contract).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent,
    }))
  : xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(what.code) })));
/** Whether a contract is up, or its code is. One that has fallen asleep still counts. */
export const isUp = async (what: Up) => (await within(15_000, server.getLedgerEntries(keyOf(what)))).entries.length > 0;

/** What the code a contract runs is called. */
export async function codeOf(contract: string): Promise<Uint8Array> {
  const found = (await within(15_000, server.getLedgerEntries(keyOf({ contract })))).entries[0]?.val;
  const runs = found?.type === "contractData" && found.contractData.val.type === "scvContractInstance" && found.contractData.val.instance.executable;
  if (!runs || runs.type !== "contractExecutableWasm") throw new Error("no code there");
  return runs.wasmHash.value;
}

/** A day at five seconds a ledger. */
const DAY_OF_LEDGERS = 17_280;
/** How many days the network still keeps this for. Nothing, or less, when it is asleep: then nobody can use it until somebody pays to wake it. */
export async function daysAwake(what: Up): Promise<number> {
  const { entries, latestLedger } = await within(15_000, server.getLedgerEntries(keyOf(what)));
  if (!entries.length) throw new Error("it is not there");
  return Math.floor(((entries[0].liveUntilLedgerSeq ?? 0) - latestLedger) / DAY_OF_LEDGERS);
}
/** Pays for so many days from now. What is asleep is woken first. */
export async function keepAwake(source: Keypair, what: Up, days: number, most: bigint) {
  const key = keyOf(what);
  if ((await daysAwake(what)) <= 0) await housekeep(source, [Operation.restoreFootprint({})], [], most, new SorobanDataBuilder().setReadWrite([key]).build());
  await housekeep(source, [Operation.extendFootprintTtl({ extendTo: days * DAY_OF_LEDGERS })], [], most, new SorobanDataBuilder().setReadOnly([key]).build());
}
export async function friendbot(account: string) {
  if (REAL) throw new Error("nothing is free on the real network");
  const r = await fetch(`https://friendbot.stellar.org/?addr=${account}`, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok && r.status !== 400) throw new Error(`friendbot ${r.status}`);
}

// ---------- calls ----------

/** Both coins count in ten-millionths: one cent is 100,000. */
export const units = (cents: number) => BigInt(cents) * 100_000n;
export const toCents = (u: bigint) => Number(u / 100_000n);

/** Dollars from a smart account to someone, as dollars. `rule` is the one it counts under. */
export function sendDollars(from: string, to: string, dollars: bigint, rule: number): Agreed {
  return { account: from, op: call(net.dollar.contract, "transfer", addr(from), addr(to), i128(dollars)), rules: [rule] };
}
/** Euros that are already euros. Only their owner can move those: our own key has no rule for them. */
export function moveEuros(from: string, to: string, euros: bigint, face = FACE_RULE): Agreed {
  return { account: from, op: call(net.euro.contract, "transfer", addr(from), addr(to), i128(euros)), rules: [face] };
}
/** Dollars from a smart account that land as euros, in one step or not at all. On the open market it takes a `route`. Our own key has no rule for the desk either. */
export function sendEuros(from: string, to: string, dollars: bigint, atLeast: bigint, route?: xdr.ScVal, face = FACE_RULE): Agreed {
  return {
    account: from,
    op: call(net.desk, "pay", addr(from), addr(to), i128(dollars), i128(atLeast), ...(route ? [route] : [])),
    within: [call(net.dollar.contract, "transfer", addr(from), addr(net.desk), i128(dollars))],
    rules: [face, face],
  };
}
export const giveBack = (from: string, euros: bigint) => call(net.euro.contract, "transfer", addr(from), addr(net.desk), i128(euros));

/** The rule a face counts under: the passkey is the owner the account was opened with. Another device's own key has a rule of its own. */
export const FACE_RULE = 0;
/** The rule our own key has for dollars. The limit is on this one. */
export const HELPER_RULE = 1;

/** Lets our own key send this account's dollars, up to a limit a day that the network keeps, and nothing else. Only the owner can approve that. */
export const letHelp = (account: string, helper: Key, limit: bigint, face = FACE_RULE): Agreed => ({
  account, rules: [face],
  op: call(account, "add_context_rule",
    list([symbol("CallContract"), addr(net.dollar.contract)]), xdr.ScVal.scvString("pennywise"), xdr.ScVal.scvVoid(), list([signerValue(helper)]),
    xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: addr(net.spendingLimit), val: struct({ spending_limit: i128(limit), period_ledgers: u32(DAY_OF_LEDGERS) }) })])),
});
/** Whether its owner approved that. */
export const helped = async (account: string): Promise<boolean> => (await readContract(call(account, "get_context_rules_count"))) > HELPER_RULE;
/** Another daily limit for our own key. Only the owner can approve that too. */
export async function changeLimit(account: string, helper: Key, limit: bigint, face = FACE_RULE): Promise<Agreed> {
  if (!(await helped(account))) return letHelp(account, helper, limit, face);
  const rule = (await dryRun(call(account, "get_context_rule", u32(HELPER_RULE)))).result!.retval;
  return { account, op: call(net.spendingLimit, "set_spending_limit", i128(limit), rule, addr(account)), rules: [face] };
}

/** One more key of theirs, for another device. It may do all the first one may, and each has a rule of its own, so that either is enough. */
export const addKey = (account: string, key: Key, face = FACE_RULE): Agreed => ({
  account, rules: [face],
  op: call(account, "add_context_rule", list([symbol("Default")]), xdr.ScVal.scvString("device"), xdr.ScVal.scvVoid(), list([signerValue(key)]), xdr.ScVal.scvMap([])),
});
/** Which rule of the account is this key's. They are numbered in turn and no number comes twice, so it is among the next few. Undefined when it has none. */
export async function ruleOf(account: string, key: Key, after = HELPER_RULE): Promise<number | undefined> {
  const next = [1, 2, 3, 4, 5].map((n) => after + n), mine = Buffer.from(key.publicKey);
  const found = await Promise.all(next.map((n) => readContract(call(account, "get_context_rule", u32(n))).catch((e) => { if (e instanceof Refused) return null; throw e; })));
  return next.find((_, i) => (found[i]?.signers as unknown[][] | undefined)?.some((s) => s.some((part) => part instanceof Uint8Array && mine.equals(part))));
}
/** The limit the network has for our own key right now. */
export const limitOn = async (account: string): Promise<bigint> =>
  (await helped(account)) ? BigInt((await readContract(call(net.spendingLimit, "get_spending_limit_data", u32(HELPER_RULE), addr(account)))).spending_limit) : 0n;

/** A new account. Its one rule is that its owner may do anything. */
export function openAccount(deployer: string, salt: Uint8Array, owner: Key) {
  const op = Operation.createCustomContract({
    address: new Address(deployer), wasmHash: Buffer.from(net.account, "hex"), salt: Buffer.from(salt),
    constructorArgs: [list([signerValue(owner)]), xdr.ScVal.scvMap([])],
  });
  return { op, address: contractAddress(net.passphrase, deployer, salt) };
}

/** What the visitor's browser hands back, checked by the network against the passkey they added. */
export function faceSignature(a: { authenticatorData: string; clientDataJSON: string; signature: string }): Uint8Array {
  const from = (s: string) => Buffer.from(s, "base64url");
  return assertion({ authenticatorData: from(a.authenticatorData), clientData: from(a.clientDataJSON), signature: rawSignature(from(a.signature)) });
}
