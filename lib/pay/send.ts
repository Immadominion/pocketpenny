/* One payment to one person, from an approved read-back to its end. */

import type { Cents } from "../money.ts";
import type { Person } from "../people.ts";
import { carry, outlive, type Ticket } from "./courier.ts";
import {
  REASON, Refused, addPasskey, askFor, balanceOf, faceSignature, network, prepare, quote, sendDollars, sendEuros, toCents, units, type Approval,
} from "./stellar.ts";
import type { Agreed, Key, Signer } from "./signing.ts";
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

const isRefusal = (e: unknown) => e instanceof Refused;

/** Asks until the network answers, then signs once. A second signature could outlive the first and pay twice. */
async function signOnce(signer: Signer, agreed: Agreed, id: string): Promise<Approval> {
  const draft = await retry("asking what to sign", 90, () => askFor(agreed, id));
  return { entry: draft.signedBy(signer, await signer.sign(draft.digest)), until: draft.until };
}

/** What the chat wants to hear about on the way. Until `leaving`, nothing has been sent. */
export type Tell = { leaving(): void; slow(): void };

async function deliver(v: Visitor, o: Order, byFace: boolean, approve: (agreed: Agreed) => Promise<Approval>, tell: Tell): Promise<Result> {
  const inEuros = o.eurCents != null;
  let release = () => {};
  if (inEuros) {
    try { release = await reserveEuros(units(o.eurCents!)); }
    catch { return { status: "failed", why: "no euros" }; }
  }
  try {
    const agreed = agreedFor(v, o, byFace);
    let dollars: bigint, approval: Approval, euros: bigint | undefined;
    try {
      [dollars, approval, euros] = await Promise.all([
        retry("counting the money", 90, () => balanceOf(net.dollar.contract, v.account)),
        approve(agreed),
        inEuros ? retry("asking the rate", 90, () => quote(units(o.cents)), isRefusal) : undefined,
      ]);
    } catch (e) { return { status: "failed", why: isRefusal(e) ? "refused" : "no line" }; }
    // the usual reason for a no, found while the approval is still in our own hands
    if (euros != null && euros < units(o.eurCents!)) return { status: "failed", why: "rate moved" };
    const before = { account: v.account, dollars };

    return await withChannel(async (channel) => {
      let ticket: Ticket;
      // the same approval each time, for as long as it is good
      try { ticket = { ...(await retry("getting ready to send", 25, () => prepare(agreed, approval, channel), isRefusal)), before }; }
      catch (e) {
        // it was never sent, but a server has seen the approval. Only once it has run out is the money sure to stay.
        if (await outlive(network, { until: approval.until, before })) return { status: "landed", ...(inEuros ? { eurCents: o.eurCents } : {}) };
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
  deliver(v, o, false, (agreed) => signOnce(penny, agreed, o.id), tell);

// ---------- Face ID ----------

export type Challenge = { challenge: string; send(answer: FaceAnswer, tell: Tell): Promise<Result> };
export type FaceAnswer = { authenticatorData: string; clientDataJSON: string; signature: string };

/** The 32 bytes the visitor's passkey signs. They stand for this one payment and run out in about a minute. */
export async function challengeFor(v: Visitor, o: Order, passkey: Key): Promise<Challenge> {
  const draft = await askFor(agreedFor(v, o, true), o.id);
  return {
    challenge: Buffer.from(draft.digest).toString("base64url"),
    async send(answer, tell) {
      let approval: Approval;
      // nonsense is turned away before it takes anyone's turn
      try { approval = { entry: draft.signedBy(passkey, faceSignature(answer)), until: draft.until }; }
      catch { return { status: "failed", why: "refused" }; }
      return deliver(v, o, true, async () => approval, tell);
    },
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
  const agreed = addPasskey(v.account, passkey);
  const approval = await signOnce(v.owner, agreed, id);
  await withChannel(async (channel) => {
    const ticket = await retry("adding a passkey", 25, () => prepare(agreed, approval, channel), isRefusal);
    const end = await carry(network, ticket);
    if (end.status !== "landed") throw new Error("could not add the passkey");
  });
}
