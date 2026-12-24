/* Carries one payment to its end, whatever the network does.

   Rules it keeps:
   - a payment is signed once. While that approval can still land, nothing new is
     signed for it; the same signed copy may be sent again, which is always safe.
   - "landed" is said only when the network shows it landed.
   - "it never left" is said only once the approval has run out, two servers have
     no record of it landing, and nobody else's transaction carried it either. A
     refusal is not enough: whoever saw the approval could still send it until then. */

export type Ticket = {
  hash: string;
  /** the signed transaction, exactly as it was sent */
  envelope: string;
  /** the last ledger it can land in */
  until: number;
  /** which payment it is, and what the account held just before. Nothing else is sent from it until this one has ended. */
  before?: { payment: string; account: string; dollars: bigint; coin?: "EUR" };
};

export type Found =
  | { status: "landed"; euros?: bigint }
  | { status: "failed" }
  | { status: "unknown" };

export type Network = {
  /** "taken" is not "landed". "rejected" means this server refused to pass it on. Throws when out of reach. */
  submit(ticket: Ticket): Promise<"taken" | "rejected">;
  /** Asks one server. Throws when out of reach. */
  look(hash: string): Promise<Found>;
  /** Asks two servers. "unknown" only when both answered and neither has it. */
  lookEverywhere(hash: string): Promise<Found>;
  /** The newest closed ledger, when both servers agree. */
  ledger(): Promise<number>;
  /** True when the payment was made after all, whoever's transaction did it. Asked once the approval has run out. */
  moneyLeft(ticket: Pick<Ticket, "before" | "until">): Promise<boolean>;
};

export type Outcome =
  /** no hash when it landed in a transaction that was not ours */
  | { status: "landed"; hash?: string; euros?: bigint }
  /** the network said no, or never saw it. The money did not move and cannot. */
  | { status: "failed"; hash: string };

export type Pace = { every: number; slowAfter: number; resendEvery: number; now(): number; sleep(ms: number): Promise<void> };
export const PACE: Pace = {
  every: 400, slowAfter: 15_000, resendEvery: 6_000,
  now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** Sends a signed payment and stays with it until its end is certain. */
export async function carry(net: Network, ticket: Ticket, onSlow: () => void = () => {}, pace: Pace = PACE): Promise<Outcome> {
  const began = pace.now();
  let sentAt = -Infinity, slow = false, refused = false, wait = pace.every;
  const doubt = () => { if (!slow) { slow = true; onSlow(); } };

  for (;;) {
    if (!refused && pace.now() - sentAt >= pace.resendEvery) {
      sentAt = pace.now();
      // no answer may still mean it arrived, and a rejected copy may be sent on, so keep looking either way
      try { if ((await net.submit(ticket)) === "rejected") doubt(); } catch { /* looking will tell */ }
    }
    if (pace.now() - began >= pace.slowAfter) doubt();

    try {
      const found = slow ? await net.lookEverywhere(ticket.hash) : await net.look(ticket.hash);
      if (found.status === "landed") return { status: "landed", hash: ticket.hash, euros: found.euros };
      if (found.status === "failed") { refused = true; doubt(); }
      if (slow && (await net.ledger()) > ticket.until) {
        // asked again after the last ledger it could use has closed
        const last = await net.lookEverywhere(ticket.hash);
        if (last.status === "landed") return { status: "landed", hash: ticket.hash, euros: last.euros };
        return (await net.moneyLeft(ticket)) ? { status: "landed" } : { status: "failed", hash: ticket.hash };
      }
      wait = refused ? 2_000 : pace.every;
    } catch {
      wait = Math.min(wait * 2, 5_000);
    }
    await pace.sleep(wait);
  }
}

/** Whether a payment left after its approval ran out without a transaction of ours.
    `listed` is what the network says left the account around then. Its own mark is the proof. A smaller balance is not:
    the count before it may have come from a server that had not heard of the payment before that.
    `early` is while a server may still be catching up. */
export function itLeft(before: bigint, has: bigint, listed?: { amount: bigint; mine: boolean }[], early = false): boolean {
  // too long ago for a list, so the balance is all there is
  if (!listed) return has < before;
  if (listed.some((t) => t.mine)) return true;
  // money is gone that nothing on the list explains, so the list may not be whole yet. Better to ask again than to say it stayed.
  // Not for ever: owners can move their own money without us, and nobody else's payment may wait for that
  if (early && has < before - listed.reduce((sum, t) => sum + t.amount, 0n)) throw new Error("something left that is not on the list");
  return false;
}

/** For an approval that was signed but never sent: waits until it cannot be used, then says whether the money went anyway. */
export async function outlive(net: Network, approval: Pick<Ticket, "until" | "before">, pace: Pace = PACE): Promise<boolean> {
  for (let wait = 1_000; ; wait = Math.min(wait * 2, 5_000)) {
    try { if ((await net.ledger()) > approval.until) return await net.moneyLeft(approval); }
    catch { /* no answer is not an answer */ }
    await pace.sleep(wait);
  }
}
