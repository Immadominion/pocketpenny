/* Carries one payment to its end, whatever the network does.

   Rules it keeps:
   - a payment is signed once. While that approval can still land, nothing new is
     signed for it; the same signed copy may be sent again, which is always safe.
   - "landed" is said only when the network shows it landed.
   - "it never left" is said only when two servers have no record of it and the
     approval has run out, so it cannot land later. */

export type Ticket = {
  hash: string;
  /** the signed transaction, exactly as it was sent */
  envelope: string;
  /** the last ledger it can land in */
  until: number;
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
};

export type Outcome =
  | { status: "landed"; hash: string; euros?: bigint }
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
  let sentAt = -Infinity, slow = false, wait = pace.every, first = true;

  for (;;) {
    if (pace.now() - sentAt >= pace.resendEvery) {
      sentAt = pace.now();
      try {
        const answer = await net.submit(ticket);
        // refused on the very first try: no other copy of it exists anywhere
        if (answer === "rejected" && first) return { status: "failed", hash: ticket.hash };
      } catch { /* it may have arrived all the same, so keep looking */ }
      first = false;
    }
    if (!slow && pace.now() - began >= pace.slowAfter) { slow = true; onSlow(); }

    try {
      const found = slow ? await net.lookEverywhere(ticket.hash) : await net.look(ticket.hash);
      if (found.status === "landed") return { status: "landed", hash: ticket.hash, euros: found.euros };
      if (found.status === "failed") return { status: "failed", hash: ticket.hash };
      if (slow && (await net.ledger()) > ticket.until) {
        // asked again after the last ledger it could use has closed
        const last = await net.lookEverywhere(ticket.hash);
        if (last.status === "landed") return { status: "landed", hash: ticket.hash, euros: last.euros };
        return { status: "failed", hash: ticket.hash };
      }
      wait = pace.every;
    } catch {
      wait = Math.min(wait * 2, 5_000);
    }
    await pace.sleep(wait);
  }
}
