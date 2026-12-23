/* Carries one payment to its end, whatever the network does.

   Rules it keeps:
   - a payment is signed once. While that approval can still land, nothing new is
     signed for it; the same signed copy may be sent again, which is always safe.
   - "landed" is said only when the network shows it landed.
   - "it never left" is said only once the approval has run out, two servers have
     no record of it landing, and nobody else used the approval. A refusal is not
     enough: whoever saw the approval could still send it until then. */

export type Ticket = {
  hash: string;
  /** the signed transaction, exactly as it was sent */
  envelope: string;
  /** the last ledger it can land in */
  until: number;
  /** where the network notes that the approval has been used, by whatever transaction carried it */
  usedKey?: string;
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
  /** True when the approval was spent, even by a transaction we did not send. */
  used(ticket: Ticket): Promise<boolean>;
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
      if (slow && (await net.used(ticket)) && found.status === "failed") return { status: "landed" };
      if (slow && (await net.ledger()) > ticket.until) {
        // asked again after the last ledger it could use has closed
        const last = await net.lookEverywhere(ticket.hash);
        if (last.status === "landed") return { status: "landed", hash: ticket.hash, euros: last.euros };
        return { status: "failed", hash: ticket.hash };
      }
      wait = refused ? 2_000 : pace.every;
    } catch {
      wait = Math.min(wait * 2, 5_000);
    }
    await pace.sleep(wait);
  }
}
