/* One payment to one person, from an approved read-back to its end. */

import type { Cents } from "../money.ts";
import type { Person } from "../people.ts";
import { carry } from "./courier.ts";
import type { Ticket } from "./courier.ts";
import { REASON, Refused, approveWith, askFor, faceSignature, network, prepare, sendDollars, sendEuros, toCents, units, addPasskey } from "./stellar.ts";
import type { Agreed, Key } from "./signing.ts";
import { addressOf, leftDesk, penny, reserveEuros, retry, returnEuros, withChannel, type Visitor } from "./treasury.ts";
import net from "./network.json" with { type: "json" };

export type Order = {
  /** never used for another payment: the network refuses a second one that carries it */
  id: string;
  person: Person;
  cents: Cents;
  /** what the read-back promised. They get this much or more, or the payment does not happen. */
  eurCents?: Cents;
};

export type Result =
  | { status: "landed"; receipt?: string; eurCents?: Cents }
  /** in every case below, the money is still where it was */
  | { status: "failed"; why: "no line" | "rate moved" | "no euros" | "refused" };

const agreedFor = (v: Visitor, o: Order, byFace: boolean): Agreed =>
  o.eurCents != null
    ? sendEuros(v.account, addressOf(o.person.id), units(o.cents), units(o.eurCents), byFace)
    : sendDollars(v.account, addressOf(o.person.id), units(o.cents), byFace);

/** How the approval gets signed: by Penny's key, or by the visitor's own face. */
type Approve = (agreed: Agreed, channel: Parameters<typeof approveWith>[3]) => Promise<Ticket>;

/** What the chat wants to hear about on the way. Until `leaving`, nothing has been sent. */
export type Tell = { leaving(): void; slow(): void };

async function deliver(v: Visitor, o: Order, byFace: boolean, approve: Approve, tell: Tell): Promise<Result> {
  const inEuros = o.eurCents != null;
  let release = () => {};
  if (inEuros) {
    try { release = await reserveEuros(units(o.eurCents!)); }
    catch { return { status: "failed", why: "no euros" }; }
  }
  try {
    return await withChannel(async (channel) => {
      let ticket: Ticket;
      try { ticket = await approve(agreedFor(v, o, byFace), channel); }
      catch (e) {
        if (!(e instanceof Refused)) return { status: "failed", why: "no line" };
        const has = (code: number) => e.codes.includes(code);
        if (inEuros && has(REASON.belowMinimum)) return { status: "failed", why: "rate moved" };
        if (inEuros && has(REASON.outOfEuros)) return { status: "failed", why: "no euros" };
        console.warn(`penny: refused before sending: ${e.message} ${e.codes}`);
        return { status: "failed", why: "refused" };
      }
      tell.leaving();
      const end = await carry(network, ticket, tell.slow);
      if (end.status === "failed") return { status: "failed", why: "refused" };
      const euros = inEuros ? (end.euros ?? units(o.eurCents!)) : 0n;
      if (inEuros) leftDesk(euros);
      return { status: "landed", ...(end.hash ? { receipt: `https://stellar.expert/explorer/testnet/tx/${end.hash}` } : {}), ...(inEuros ? { eurCents: toCents(euros) } : {}) };
    });
  } finally {
    release();
    if (inEuros) void returnEuros(o.person.id);
  }
}

/** On a plain yes, up to the daily limit, which the account itself enforces. */
export const sendOnYes = (v: Visitor, o: Order, tell: Tell) =>
  deliver(v, o, false, (agreed, channel) =>
    // nothing has been sent yet, so trying again here is safe
    retry("getting ready to send", 90, () => approveWith(penny, agreed, o.id, channel), (e) => e instanceof Refused), tell);

// ---------- Face ID ----------

export type Challenge = { challenge: string; send(answer: FaceAnswer, tell: Tell): Promise<Result> };
export type FaceAnswer = { authenticatorData: string; clientDataJSON: string; signature: string };

/** The 32 bytes the visitor's passkey signs. They stand for this one payment and run out in about a minute. */
export async function challengeFor(v: Visitor, o: Order, passkey: Key): Promise<Challenge> {
  const draft = await askFor(agreedFor(v, o, true), o.id);
  return {
    challenge: Buffer.from(draft.digest).toString("base64url"),
    // the signature runs out in a minute, so there is less time to try again
    send: (answer, tell) => deliver(v, o, true, (agreed, channel) =>
      retry("getting ready to send", 25, () => prepare(agreed, draft.signedBy(passkey, faceSignature(answer)), draft.until, channel), (e) => e instanceof Refused), tell),
  };
}

/** The last 65 bytes of the key a browser hands over are the key itself. */
export function passkeyFrom(spki: string): Key {
  const der = Buffer.from(spki, "base64url");
  const publicKey = der.subarray(-65);
  if (der.length !== 91 || publicKey[0] !== 4) throw new Error("not a passkey we can use");
  return { verifier: net.passkeyVerifier, publicKey };
}
/** Makes the visitor's passkey an owner of their account. */
export async function learnFace(v: Visitor, passkey: Key, id: string) {
  await withChannel(async (channel) => {
    const ticket = await approveWith(v.owner, addPasskey(v.account, passkey), id, channel);
    const end = await carry(network, ticket);
    if (end.status !== "landed") throw new Error("could not add the passkey");
  });
}
