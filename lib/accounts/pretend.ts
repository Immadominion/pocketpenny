/* Only for tests: phones with passkeys on them, and a network that does as it is told. */

import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import type { AppId } from "../handles.ts";
import { inMemory, type Keep } from "../keep.ts";
import type { FaceAnswer, Order } from "../pay/send.ts";
import { createAccounts, type Line, type Member, type Money, type MoneyLine } from "./accounts.ts";
import { createMembers, isNo, type House } from "./members.ts";
import { sameHandle, type Handle } from "../handles.ts";

export const HERE = "https://pennywise.test";
export const tick = (ms = 1) => new Promise((r) => setTimeout(r, ms));
export const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");
export const sha = (b: string | Uint8Array) => createHash("sha256").update(b).digest();

/** A phone with a passkey on it. */
export function phone(id: string) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const spki = publicKey.export({ format: "der", type: "spki" });
  return { credentialId: id, publicKey: b64(spki), raw: new Uint8Array(spki.subarray(-65)), signs: (q: string, how: Parameters<typeof answer>[2] = {}) => answer(privateKey, q, how) };
}
export function answer(key: KeyObject, question: string, { origin = HERE, type = "webauthn.get", flags = 5, host = "pennywise.test" } = {}): FaceAnswer {
  const client = Buffer.from(JSON.stringify({ type, challenge: question, origin })), about = Buffer.concat([sha(host), Buffer.from([flags]), Buffer.alloc(4)]);
  return { clientDataJSON: b64(client), authenticatorData: b64(about), signature: b64(sign("sha256", Buffer.concat([about, sha(client)]), key)) };
}

/** what the network says each account holds */
export type Net = Record<string, { dollars: number; euros: number }>;
/** With a `keep` and a `net` that were used before, this is the same server after a restart. */
export function pretend({ keep = inMemory(), net = {}, money: more = {}, house: over = {}, most = 4, open, apps }: {
  keep?: Keep; net?: Net; money?: Partial<Money>; house?: Partial<House>; most?: number; open?: boolean; apps?: AppId[];
} = {}) {
  /** the pool: what a share is worth in millionths of a millionth, and who has how many */
  const pool = { per: 1_000_000_000_000n, rate: 550, open: true, free: 1_000_000, shares: {} as Record<string, bigint>, asked: 0 };
  const orders: Order[] = [], limits: Record<string, number> = {}, rules: Record<string, string[]> = {};
  const held = (a: string) => (net[a] ??= { dollars: 0, euros: 0 });
  const move = (from: string, o: Order) => {
    orders.push(o);
    if (o.coin) held(from).euros -= o.eurCents!; else held(from).dollars -= o.cents;
    if (o.eurCents != null) held(o.to).euros += o.eurCents; else held(o.to).dollars += o.cents;
    return { status: "landed" as const, receipt: "r", ...(o.eurCents != null && !o.coin ? { eurCents: o.eurCents } : {}) };
  };
  const accounts = createAccounts({
    market: async () => ({ rateMicros: 934_632, fresh: true }),
    openFor: async (_owner, salt) => ({ account: `C ${salt}`, salt }),
    begun: () => false, carryOn: async () => { throw new Error("nothing to carry on"); },
    sendOnYes: async (v, o) => move(v.account, o),
    challengeFor: async (v, o) => ({ challenge: `sign ${o.to} ${o.cents}`, send: async () => move(v.account, o) }),
    passkeyFrom: () => ({ verifier: "V", publicKey: new Uint8Array(65) }), ...more,
  }, keep);
  const m = createMembers(accounts, {
    room: () => ({ anybody: 1_000, owed: 1_000, doors: 1_000 }), fill: () => "G house", holds: async (a) => ({ ...held(a) }), saltFor: (id) => `salt ${id}`, addressFor: (salt) => `C ${salt}`, ownerOf: async () => null,
    beginning: (a, until) => ({ question: b64(sha(`begin ${a} ${until}`)), yes: () => `begin ${a} ${until}` }),
    openDoor: async (salt) => `G ${salt}`, doorFor: async () => undefined,
    // the network's own word on the limit, which only this passkey changes
    limitOf: async (a) => limits[a] ?? 5_000,
    limitFor: async (a, cents, passkey) => ({ challenge: `limit ${cents}`, set: async (x) => { if (x.signature !== passkey) return false; limits[a] = cents; return true; } }),
    pool: async () => { pool.asked++; return { per: pool.per, rate: pool.rate, open: pool.open, free: pool.free }; },
    sharesOf: async (a) => pool.shares[a] ?? 0n,
    lendFor: async (a, cents, passkey) => ({ challenge: `lend ${cents}`, set: async (x) => {
      if (x.signature !== passkey || held(a).dollars < cents) return false;
      held(a).dollars -= cents;
      pool.shares[a] = (pool.shares[a] ?? 0n) + (BigInt(cents) * 100_000n * 1_000_000_000_000n) / pool.per;
      return true;
    } }),
    takeFor: async (a, amount, passkey) => ({ challenge: `take ${typeof amount === "number" ? amount : "all"}`, set: async (x) => {
      if (x.signature !== passkey) return false;
      const has = pool.shares[a] ?? 0n, gone = typeof amount === "number" ? (BigInt(amount) * 100_000n * 1_000_000_000_000n) / pool.per + 1n : has;
      pool.shares[a] = has - gone;
      held(a).dollars += typeof amount === "number" ? amount : Number((has * pool.per) / 1_000_000_000_000n / 100_000n);
      return true;
    } }),
    // another passkey, which only this one lets in. The numbers go up from there
    keyFor: async (a, more, passkey) => ({ challenge: `key ${more}`, set: async (x) => { if (x.signature !== passkey) return false; (rules[a] ??= []).push(more); return true; } }),
    ruleOn: async (a, more) => { const n = (rules[a] ?? []).indexOf(more); return n < 0 ? undefined : n + 2; },
    carryIn: async () => ({ cents: 0, own: 0 }), worth: async (own) => Math.floor(own / 1_000_000), swapAt: async (_, _much, seen) => seen, mayGo: async (_a, to) => (to === "GEXCHANGE" ? "memo" : to.startsWith("G") ? "yes" : "never"), nameless: (w) => b64(sha(w)), pepper: (w) => sha(`pepper ${w}`), ...over,
  }, keep, { most, open, apps: () => apps ?? [], account: { most: 20_000 } });
  return { accounts, m, orders, net, held, limits, rules, keep, move, pool };
}
export type P = ReturnType<typeof pretend>;
/** What a new passkey hands over: itself, and what it signed first. */
export function shows(p: P, ph: ReturnType<typeof phone>) {
  const { question, slip } = p.m.begin(ph.credentialId, ph.publicKey, 1_000);
  return { credentialId: ph.credentialId, publicKey: ph.publicKey, slip, origin: HERE, answer: ph.signs(question) };
}
export const join = (p: P, code: string, name: string, coin: "USD" | "EUR" = "USD", ph = phone(`key ${name}`)) => comes(p, name, { code, coin, ph });
let nobody = 0;
/** How somebody logs in when a test is not about that. */
export const login = (name = "") => ({ app: "github" as const, name: `${name.toLowerCase().replace(/[^a-z]/g, "") || "x"}-${++nobody}`, uid: `github ${nobody}` });
export const says = (p: P, s: Member, words: string) => { const on = p.accounts.view(s).waiting?.id; return p.accounts.text(s, words, (id) => id === on); };
export const last = (s: Member) => (s.lines.findLast((l) => l.kind === "text") as Extract<Line, { kind: "text" }>)?.text;
export const done = async (p: P, ...all: Member[]) => { while (all.some((s) => p.accounts.moving(s))) await tick(); };
export const refused = (words: RegExp) => (e: unknown) => isNo(e) && words.test(e.message);
/** Two people who know each other, and what the first one has. */
export async function two(p: P, coin: "USD" | "EUR" = "USD", dollars = 10_000) {
  const ada = join(p, p.m.first(), "Ada"), code = p.m.invite(ada, "Benji").code, ben = join(p, code, "Ben", coin);
  await tick();
  p.held(ada.wallet!.account).dollars = dollars;
  ada.account = { ...ada.account, balance: dollars };
  p.m.call(ben, ada.id, "Ada");
  return { ada, ben, code };
}

/** Everybody in one place, open to anybody: Ada has $100, and nobody knows anybody. */
export const comes = (p: P, name: string, { ph = phone(`key ${name}`), ticket, ...more }: { ticket?: string; link?: string; code?: string; coin?: "USD" | "EUR"; look?: unknown; ph?: ReturnType<typeof phone> } = {}) => {
  const by: Handle = login(name), s = p.m.comeIn({ name, ...more, ticket: ticket ?? p.m.names.ticket(by), ...shows(p, ph) });
  // the username that came with it is not what the test is about either
  if (!ticket) s.me.handles = s.me.handles!.filter((h) => !sameHandle(h, by));
  return s;
};
export async function rich(p: P, name: string, dollars = 10_000) {
  const s = comes(p, name);
  await tick();
  p.held(s.wallet!.account).dollars = dollars;
  s.account = { ...s.account, balance: dollars };
  p.accounts.save(s);
  return s;
}
export const moneyOf = (s: Member) => s.lines.filter((l): l is MoneyLine => l.kind === "money");
/** Presses Yes under the payment that is waiting. */
export const yes = (p: P, s: Member) => p.accounts.button(s, "yes", p.accounts.view(s).waiting!.id);
