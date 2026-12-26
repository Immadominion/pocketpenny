/* One payment, at most once, even if the server stops in the middle of it.

   Two things are written down before anyone outside this process hears of them:
   the signed approval, and the exact transaction that carries it. So after a
   restart the same id either carries on with the same signed copy, or was never
   signed at all. Nothing is ever signed twice for one id. */

import type { Cents } from "../money.ts";
import type { Keep } from "../keep.ts";
import { PACE, carry, outlive, type Network, type Pace } from "./courier.ts";

export type Why = "no line" | "rate moved" | "no euros" | "refused" | "away";
export type Result =
  | { status: "landed"; receipt?: string; eurCents?: Cents }
  /** in every case, the money is still where it was */
  | { status: "failed"; why: Why };

/** What the chat wants to hear about on the way. Until `leaving`, nothing has been sent. */
export type Tell = { leaving(): void; slow(): void };

/** An approval nobody else has seen yet. `dollars` is what the account held before it, as text because it is a big number.
    With `coin` it is euros that move, and `dollars` counts those. */
export type Signed = { entry: string; until: number; account: string; dollars: string; coin?: "EUR" };
type Sealed = { hash: string; envelope: string; channel: string };
type Written = { signed: Signed; sealed?: Sealed } | { end: Result; at: number };

const KIND = "payment", MONTH = 30 * 86_400_000;

/** The list of payments that were ever signed, and how each one ended. */
export function openBook(keep: Keep) {
  for (const [id, w] of keep.all<Written>(KIND)) if ("end" in w && Date.now() - w.at > MONTH) keep.drop(KIND, id);
  return {
    get: (id: string) => keep.get<Written>(KIND, id),
    put: (id: string, w: Written) => keep.put(KIND, id, w),
    /** True once this payment may have been seen by anyone else. */
    has: (id: string) => keep.get<Written>(KIND, id) != null,
    /** Accounts that may still have a transaction in the air from before a restart. */
    channels: () => keep.all<Written>(KIND).flatMap(([, w]) => ("signed" in w && w.sealed ? [w.sealed.channel] : [])),
  };
}
export type Book = ReturnType<typeof openBook>;

export type Steps = {
  /** Signs, and shows the result to nobody. */
  approve(): Promise<Signed | { why: Why }>;
  /** Has the network check the approval, and puts it in a transaction. Throws when that is not possible. */
  seal(signed: Signed, channel: string): Promise<Omit<Sealed, "channel">>;
  whyNot(e: unknown): Why;
  /** `held` is a channel this payment was already using. */
  withChannel<T>(fn: (channel: string) => Promise<T>, held?: string): Promise<T>;
  /** Turns the network's answer into what the chat needs. `euros` is missing when we could not read it. */
  landed(end: { hash?: string; euros?: bigint }): Result;
};

export async function payOnce(id: string, book: Book, network: Network, steps: Steps, tell: Tell, pace: Pace = PACE): Promise<Result> {
  let known = book.get(id);
  if (known && "end" in known) return known.end;
  if (!known) {
    const signed = await steps.approve();
    if ("why" in signed) return { status: "failed", why: signed.why };
    // on disk first. If that fails, nobody has seen the approval and nobody will.
    try { book.put(id, known = { signed }); } catch (e) { console.error("pocketpenny: could not write a payment down:", e); return { status: "failed", why: "no line" }; }
  }
  const { signed, sealed: before } = known;
  const pending = { until: signed.until, before: { payment: id, account: signed.account, dollars: BigInt(signed.dollars), ...(signed.coin ? { coin: signed.coin } : {}) } };
  const finish = (end: Result): Result => {
    try { book.put(id, { end, at: Date.now() }); } catch (e) { console.error("pocketpenny: could not write an ending down:", e); }
    return end;
  };

  const end = await steps.withChannel(async (channel): Promise<Result | { notSent: unknown }> => {
    let sealed = before;
    // after a restart it may be there already
    const found = sealed && (await network.lookEverywhere(sealed.hash).catch(() => undefined));
    if (found?.status === "landed") return finish(steps.landed({ hash: sealed!.hash, euros: found.euros }));
    if (!sealed) {
      try {
        sealed = { ...(await steps.seal(signed, channel)), channel };
        book.put(id, { signed, sealed });
      } catch (e) { return { notSent: e }; }
    }
    tell.leaving();
    const end = await carry(network, { ...sealed, ...pending }, tell.slow, pace);
    return finish(end.status === "landed" ? steps.landed(end) : { status: "failed", why: "refused" });
  }, before?.channel);
  if (!("notSent" in end)) return end;
  // it was never sent, but a server has seen the approval. Only once it has run out is the money sure to stay.
  // Nobody else has to wait for that, so the channel is free again
  return finish((await outlive(network, pending, pace)) ? steps.landed({}) : { status: "failed", why: steps.whyNot(end.notSent) });
}
