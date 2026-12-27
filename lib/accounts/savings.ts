/* What somebody puts by: one pot, with goals drawn over it.

   - Money is put by in our own books first. It stays in their account, out of the way of what
     they spend. That is instant, costs nothing and needs no passkey, so it can go by itself:
     what is missing to the next dollar, a share of what comes in, or the same every week.
   - From there it can be lent out and earn. That leaves their account, so their passkey
     approves it, and the way back too. We cannot do either.
   - A move is written down before it is sent. If we never hear how it went, the network says
     so: their shares changed, or the approval ran out and they did not. Until then that much
     is neither spent nor counted twice.
   - What it earns belongs to no goal. */

import { randomBytes } from "node:crypto";
import { putBy, type Every } from "../brain/brain.ts";
import { GOAL_THINGS, type GoalThing } from "../looks.ts";
import { both, usd, type Cents } from "../money.ts";
import type { Change, FaceAnswer } from "../pay/send.ts";
import type { Accounts, Member, Passkey } from "./accounts.ts";
import { No } from "./no.ts";
import { after } from "./repeats.ts";

export type Goal = { id: string; name: string; thing: GoalThing; cents: Cents; target?: Cents };
type Regular = { cents: Cents; every: Every; goal?: string; day: number; due: number; next: number; tries: number; why?: string };
export type Saves = {
  goals: Goal[];
  /** where the change goes when it is rounded up */
  into?: string;
  every?: Regular;
  share?: { percent: number; goal?: string };
  /** What is lent out: how many shares, what one was worth when we last wrote it down, and what went in less what came out. More came out than went in once it earned, so that can be under nothing. */
  lent?: { shares: string; per: string; put: Cents };
  /** `shares`: how many there were before. `waiting` comes along out of what does not earn. */
  pending?: { way: "in" | "out"; cents: Cents; shares: string; until: number; waiting?: Cents; goal?: string };
  /** when it was lent out or taken back, lately */
  moves?: number[];
};
/** What it needs from the money side. Tests pass a pretend one. */
export type Lender = {
  pool(): Promise<{ per: bigint; rate: number; open: boolean; free: Cents }>;
  sharesOf(account: string): Promise<bigint>;
  /** `set` is false when nothing was sent, and throws when nobody knows */
  lendFor(account: string, cents: Cents, passkey: string, rule?: number): Promise<Change>;
  takeFor(account: string, amount: Cents | { all: bigint }, passkey: string, rule?: number): Promise<Change>;
};

const DAY = 86_400_000, WORTH = 1_000_000_000_000n;
/** The most that may earn for one person while this is new. */
export const MOST_EARNING: Cents = 50_000;
/** Each one costs us a fee. */
const MOVES_A_DAY = 10;
/** An approval is good for about a minute. After this long it is over for certain. */
const OVER = 3 * 60_000;
const MOST_GOALS = 8, MOST_REGULAR: Cents = 20_000, TRIES = 3;
export const SHARES = [5, 10, 20, 50];
/** The pool rounds down by a hair, and $5 put in is still $5. */
const toCents = (u: bigint): Cents => Number((u + 2n) / 100_000n);

export function createSavings(accounts: Accounts, house: Lender) {
  const of = (s: Member): Saves => (s.me.saves ??= { goals: [] });
  let pool: Awaited<ReturnType<Lender["pool"]>> | undefined, reading: Promise<void> | undefined, askedAt = 0;
  const lent = (s: Member) => s.me.saves?.lent;
  const unitsOf = (s: Member): bigint => { const l = lent(s); return l ? (BigInt(l.shares) * (pool?.per ?? BigInt(l.per))) / WORTH : 0n; };
  const earning = (s: Member) => toCents(unitsOf(s));
  const onItsWay = (s: Member) => { const p = s.me.saves?.pending; return p?.way === "in" ? p.cents : 0; };
  const total = (s: Member): Cents => s.account.jar + earning(s) + onItsWay(s);
  /** Never more in goals than there is, whatever happened to it. The last ones give first. */
  function goalsOf(s: Member): Goal[] {
    let left = total(s);
    return (s.me.saves?.goals ?? []).map((g) => { const cents = Math.min(g.cents, left); left -= cents; return cents === g.cents ? g : { ...g, cents }; });
  }
  const loose = (s: Member) => total(s) - goalsOf(s).reduce((n, g) => n + g.cents, 0);
  const room = (s: Member) => (pool?.open ? Math.max(0, MOST_EARNING - earning(s) - onItsWay(s)) : 0);

  async function read() {
    const now = Date.now();
    try {
      pool = await house.pool();
      askedAt = now;
      for (const s of accounts.all()) if (lent(s)) s.account = { ...s.account, earning: earning(s) };
    } catch (e) { askedAt = now - 45_000; console.warn(`pocketpenny: asking what savings earn: ${(e as Error).message}`); }
    finally { reading = undefined; }
  }
  /** What the pool pays, at most a minute old, or asked `again`. When nobody answers, the last thing it said still stands. */
  async function fresh(again = false) {
    await reading;
    if (again || Date.now() - askedAt >= 60_000) await (reading ??= read());
    return pool;
  }

  // ---------- goals ----------

  const goalIn = (s: Member, id?: string) => {
    if (!id) return;
    const g = s.me.saves?.goals.find((x) => x.id === id);
    if (!g) throw new No("That goal isn't there anymore.");
    return g;
  };
  /** Writes down what the page shows, before anything is added to it or taken from it. */
  const fit = (s: Member) => { of(s).goals = goalsOf(s); };
  const toGoal = (s: Member, id: string | undefined, cents: Cents) => { fit(s); const g = of(s).goals.find((x) => x.id === id); if (g) g.cents += cents; };
  function setGoal(s: Member, id: string | undefined, said: { name: string; thing: unknown; target: Cents }) {
    accounts.hear(s);
    const name = said.name.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 24), thing = GOAL_THINGS.find((t) => t === said.thing) ?? "other", target = Math.min(Math.max(0, said.target), 100_000_000) || undefined;
    if (!name) throw new No("Give it a name.");
    const was = goalIn(s, id), saves = of(s);
    if (saves.goals.some((g) => g !== was && g.name.toLowerCase() === name.toLowerCase())) throw new No(`You have one called ${name} already.`);
    if (was) { was.name = name; was.thing = thing; if (target) was.target = target; else delete was.target; }
    else {
      if (saves.goals.length >= MOST_GOALS) throw new No("Eight goals is the most.");
      saves.goals.push({ id: randomBytes(6).toString("base64url"), name, thing, cents: 0, ...(target ? { target } : {}) });
    }
    accounts.touch(s);
  }
  /** What was in it stays in savings. */
  function dropGoal(s: Member, id: string) {
    accounts.hear(s);
    goalIn(s, id);
    const saves = of(s);
    saves.goals = saves.goals.filter((g) => g.id !== id);
    if (saves.into === id) delete saves.into;
    for (const x of [saves.every, saves.share, saves.pending]) if (x?.goal === id) delete x.goal;
    accounts.touch(s);
  }

  // ---------- putting by ----------

  function put(s: Member, cents: Cents, goal?: string): string | undefined {
    const o = putBy(s.account, cents);
    if ("why" in o) return o.why;
    // the goals are fitted to what there was
    fit(s);
    s.account = o.account;
    toGoal(s, goal, cents);
    accounts.touch(s);
  }
  /** Money that leaves what they spend, or comes back to it, is in their list like everything else. */
  const wrote = (s: Member, cents: Cents, goal?: string, itself?: true) => {
    const name = s.me.saves?.goals.find((g) => g.id === goal)?.name;
    accounts.add(s, { id: s.nextLine++, kind: "saved", cents, at: Date.now(), ...(name ? { goal: name } : {}), ...(itself ? { itself } : {}) });
  };
  function save(s: Member, cents: Cents, goal?: string) {
    accounts.hear(s);
    goalIn(s, goal);
    const why = put(s, cents, goal);
    if (why) throw new No(why);
    wrote(s, cents, goal);
  }
  function roundUp(s: Member, on: boolean, goal?: string) {
    accounts.hear(s);
    goalIn(s, goal);
    if (goal) of(s).into = goal; else delete of(s).into;
    accounts.roundUp(s, on);
    accounts.touch(s);
  }
  /** Some of every dollar that comes in. */
  function share(s: Member, percent: number, goal?: string) {
    accounts.hear(s);
    goalIn(s, goal);
    if (SHARES.includes(percent)) of(s).share = { percent, ...(goal ? { goal } : {}) }; else delete of(s).share;
    accounts.touch(s);
  }
  accounts.whenSaved((s, cents) => toGoal(s, s.me.saves?.into, cents));
  accounts.whenPaid((s, line) => {
    const { share: some } = s.me.saves ?? {}, cents = some ? Math.floor((line.cents * some.percent) / 100) : 0;
    if (cents && !put(s, Math.min(cents, s.account.balance), some!.goal)) line.saved = cents;
  });

  /** The first one goes in now. Nothing at all stops it. */
  function regular(s: Member, cents: Cents, every: Every, goal?: string) {
    accounts.hear(s);
    goalIn(s, goal);
    const saves = of(s), was = saves.every, into = goal ? { goal } : {};
    if (!cents) { delete saves.every; return accounts.touch(s); }
    if (cents > MOST_REGULAR) throw new No(`${usd(MOST_REGULAR)} at a time is the most.`);
    if (was?.every === every) { const { goal: _, why: __, ...rest } = was; saves.every = { ...rest, cents, ...into }; return accounts.touch(s); }
    const why = put(s, cents, goal);
    if (why) throw new No(why);
    wrote(s, cents, goal, true);
    const now = Date.now(), day = new Date(now).getUTCDate(), due = after(now, every, day);
    saves.every = { cents, every, day, due, next: due, tries: 0, ...into };
  }
  /** Like a payment that repeats: tried again the next day, and never more than once for the same day. */
  function run(now = Date.now()) {
    for (const s of accounts.all()) {
      const r = s.me.saves?.every;
      if (!r || r.next > now) continue;
      const why = put(s, r.cents, r.goal), tries = r.tries + 1;
      if (!why || tries >= TRIES) { while (r.due <= now) r.due = after(r.due, r.every, r.day); r.next = r.due; r.tries = 0; }
      else { r.next = now + DAY; r.tries = tries; }
      if (why) {
        r.why = why;
        accounts.news(s, { title: `Didn't save ${both(r.cents)}`, body: why, to: "/app/savings" });
      } else { delete r.why; wrote(s, r.cents, r.goal, true); }
      accounts.touch(s);
    }
  }

  // ---------- lent out, and back ----------

  type Asked = { way: "in" | "out"; cents: Cents; waiting?: Cents; goal?: string; change: Change };
  const asked = new Map<string, Asked>(), sending = new Set<string>(), known = new Set<string>();
  const moving = (s: Member) => s.me.saves?.pending?.way;
  const still = (s: Member) => { if (moving(s) || sending.has(s.id)) throw new No("The last one is still on its way. Give it a minute."); };
  const lately = (s: Member) => (s.me.saves?.moves ?? []).filter((t) => Date.now() - t < DAY);
  function mayMove(s: Member) { if (lately(s).length >= MOVES_A_DAY) throw new No("You moved it a lot today. Try again tomorrow."); }
  type Proof = { prove: string; credentialId: string } | undefined;
  const back = (by: Passkey, change: Change): Proof => ({ prove: change.challenge, credentialId: by.credentialId });

  /** Everything that waits starts to earn. Asked first, it says what their passkey has to sign. */
  async function earn(s: Member, answer: FaceAnswer | undefined, by: Passkey): Promise<Proof> {
    accounts.hear(s);
    still(s);
    if (answer) return void (await carry(s, "in", answer));
    const { account } = await accounts.walletOf(s);
    await fresh();
    if (!pool?.open) throw new No("Nothing new can earn right now. It stays in your savings.");
    const cents = Math.min(s.account.jar, room(s));
    if (!cents) throw new No(s.account.jar ? `${usd(MOST_EARNING)} is the most that can earn for now.` : "Nothing is waiting to earn.");
    mayMove(s);
    const change = await house.lendFor(account, cents, by.publicKey, by.rule);
    asked.set(s.id, { way: "in", cents, change });
    return back(by, change);
  }
  /** Back to what they spend. What does not earn goes first, and for that a yes is enough. */
  async function take(s: Member, cents: Cents, goal: string | undefined, answer: FaceAnswer | undefined, by: Passkey): Promise<Proof> {
    accounts.hear(s);
    still(s);
    const g = goalIn(s, goal), has = g ? goalsOf(s).find((x) => x.id === goal)!.cents : loose(s);
    if (answer) return void (await carry(s, "out", answer, cents));
    if (cents > has) throw new No(`You have ${both(has)} in ${g?.name ?? (s.me.saves?.goals.length ? "there without a goal" : "your savings")}.`);
    const waiting = Math.min(s.account.jar, cents), rest = cents - waiting;
    if (!rest) { fit(s); toGoal(s, goal, -cents); s.account = { ...s.account, jar: s.account.jar - cents, balance: s.account.balance + cents }; return void wrote(s, -cents, goal); }
    const { account } = await accounts.walletOf(s);
    await fresh();
    if (pool && pool.free < rest) throw new No(pool.free ? `Nearly all of it is lent out right now. ${both(pool.free)} can come back today.` : "All of it is lent out right now. Try again later.");
    mayMove(s);
    const change = await house.takeFor(account, rest >= earning(s) ? { all: unitsOf(s) } : rest, by.publicKey, by.rule);
    asked.set(s.id, { way: "out", cents: rest, waiting, goal, change });
    return back(by, change);
  }

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function carry(s: Member, way: "in" | "out", answer: FaceAnswer, said?: Cents) {
    const a = asked.get(s.id);
    asked.delete(s.id);
    // they may have moved some of it since they were asked
    if (!a || a.way !== way || (a.waiting ?? a.cents) > s.account.jar || (way === "out" && a.cents + a.waiting! !== said)) throw new No("That took too long. Try once more.");
    const saves = of(s);
    fit(s);
    saves.moves = [...lately(s), Date.now()];
    saves.pending = { way, cents: a.cents, shares: lent(s)?.shares ?? "0", until: Date.now() + OVER, ...(way === "out" ? { waiting: a.waiting, ...(a.goal ? { goal: a.goal } : {}) } : {}) };
    if (way === "in") s.account = { ...s.account, jar: s.account.jar - a.cents };
    accounts.stir(s);
    // it is on disk before it is on its way
    accounts.save(s);
    sending.add(s.id);
    let sent: boolean | undefined;
    try { sent = await a.change.set(answer); }
    catch (e) { console.warn(`pocketpenny: moving savings: ${(e as Error).message}`); }
    finally { sending.delete(s.id); }
    if (sent === false) { undo(s); throw new No("That didn't go through. Nothing moved."); }
    // a server can be a little behind the network
    for (let i = 0; i < 6 && moving(s); i++) { if (i) await wait(1_500); await settle(s).catch(() => {}); }
  }
  /** It never happened. */
  function undo(s: Member) {
    const saves = of(s), p = saves.pending;
    if (!p) return;
    delete saves.pending;
    if (p.way === "in") s.account = { ...s.account, jar: s.account.jar + p.cents };
    accounts.stir(s);
    accounts.touch(s);
  }
  /** Asks the network how it went. */
  async function settle(s: Member) {
    const p = s.me.saves?.pending;
    if (!p || sending.has(s.id) || !s.wallet) return;
    const late = Date.now() > p.until, shares = await house.sharesOf(s.wallet.account);
    if (s.me.saves?.pending !== p) return;
    if (shares === BigInt(p.shares)) { if (late) undo(s); return; }
    // a share is worth a little more by the minute, and these changed hands at what it is now. With an older price a penny seems gone
    await fresh(true);
    if (s.me.saves?.pending !== p) return;
    const saves = of(s), was = saves.lent;
    delete saves.pending;
    if (p.way === "in") { saves.lent = { shares: `${shares}`, per: `${pool?.per ?? was?.per ?? WORTH}`, put: (was?.put ?? 0) + p.cents }; }
    else {
      const waiting = Math.min(p.waiting ?? 0, s.account.jar), all = p.cents + waiting;
      saves.lent = { ...was!, shares: `${shares}`, per: `${pool?.per ?? was!.per}`, put: was!.put - p.cents };
      const g = saves.goals.find((x) => x.id === p.goal);
      if (g) g.cents = Math.max(0, g.cents - all);
      s.account = { ...s.account, jar: s.account.jar - waiting, balance: s.account.balance + all };
      fit(s);
      wrote(s, -all, p.goal);
    }
    s.account = { ...s.account, earning: earning(s) };
    accounts.stir(s);
    accounts.touch(s);
  }
  /** Goes on with what a restart left behind, and once asks the network what is lent out, in case our own list is older than that. */
  async function mind(s: Member) {
    if (!s.wallet || sending.has(s.id)) return;
    if (moving(s)) return settle(s);
    if (known.has(s.id)) return;
    const shares = await house.sharesOf(s.wallet.account), was = lent(s);
    if (moving(s) || sending.has(s.id)) return;
    if (shares !== BigInt(was?.shares ?? 0)) {
      await fresh();
      if (!pool) return;
      if (moving(s) || sending.has(s.id)) return;
      const more = ((shares - BigInt(was?.shares ?? 0)) * pool.per) / WORTH;
      of(s).lent = { shares: `${shares}`, per: `${pool.per}`, put: (was?.put ?? 0) + toCents(more) };
      s.account = { ...s.account, earning: earning(s) };
      accounts.touch(s);
    }
    known.add(s.id);
  }

  const dollars = (u: bigint) => Number(u) / 1e7;
  const view = (s: Member) => {
    const saves = s.me.saves, exact = dollars(unitsOf(s)), r = saves?.every;
    return {
      cents: total(s), waiting: s.account.jar, earning: earning(s), exact, made: Math.max(0, saves?.lent ? exact - saves.lent.put / 100 : 0),
      rate: pool?.rate ?? null, room: room(s), ...(moving(s) ? { moving: moving(s) } : {}), goals: goalsOf(s),
      roundUp: { on: !!s.account.roundUp, ...(saves?.into ? { goal: saves.into } : {}) }, ...(saves?.share ? { share: saves.share } : {}),
      ...(r ? { every: { cents: r.cents, every: r.every, next: r.next, ...(r.goal ? { goal: r.goal } : {}), ...(r.why ? { why: r.why } : {}) } } : {}),
    };
  };
  return { save, take, earn, setGoal, dropGoal, roundUp, share, regular, run, settle, mind, fresh, moving, view };
}
