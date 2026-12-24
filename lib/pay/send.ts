/* One payment to one person, from an approved read-back to its end. */

import { xdr } from "@stellar/stellar-sdk";
import type { Cents } from "../money.ts";
import type { Person } from "../people.ts";
import { carry } from "./courier.ts";
import { payOnce, type Result, type Steps, type Tell, type Why } from "./once.ts";
import {
  FACE_RULE, REASON, Refused, addPasskey, askFor, balanceOf, faceSignature, hasPasskey, network, prepare, quote, sendDollars, sendEuros, toCents, units, type Approval,
} from "./stellar.ts";
import { EXPLORER_URL } from "../site.ts";
import type { Agreed, Key, Signer } from "./signing.ts";
import { addressOf, book, channelOf, leftDesk, penny, reserveEuros, retry, returnEuros, withChannel, type Visitor } from "./treasury.ts";
import net from "./network.json" with { type: "json" };

export type { Result, Tell };
export type Order = {
  /** never used for another payment: the network refuses a second one that carries it */
  id: string;
  person: Person;
  /** their account, when it is a real person's. Without it, it is one of the made-up friends. */
  to?: string;
  cents: Cents;
  /** what the read-back promised. They get this much or more, or the payment does not happen. */
  eurCents?: Cents;
};

const agreedFor = (v: Visitor, { to, person, cents, eurCents }: Order, byFace: boolean): Agreed =>
  eurCents != null
    ? sendEuros(v.account, to ?? addressOf(person.id), units(cents), units(eurCents), byFace)
    : sendDollars(v.account, to ?? addressOf(person.id), units(cents), byFace);

const isRefusal = (e: unknown) => e instanceof Refused;

/** Asks until the network answers, then signs once. A second signature could outlive the first and pay twice. */
async function signOnce(signer: Signer, agreed: Agreed, id: string): Promise<Approval> {
  const draft = await retry("asking what to sign", 90, () => askFor(agreed, id));
  return { entry: draft.signedBy(signer, await signer.sign(draft.digest)), until: draft.until };
}

/** Pays, or carries on with a payment that was already under way. `approve` is only called for a payment nobody has signed yet. */
async function deliver(v: Visitor, o: Order, byFace: boolean, approve: (agreed: Agreed) => Promise<Approval>, tell: Tell): Promise<Result> {
  const inEuros = o.eurCents != null, agreed = agreedFor(v, o, byFace);
  let release = () => {};
  const steps: Steps = {
    async approve() {
      if (inEuros) {
        try { release = await reserveEuros(units(o.eurCents!)); }
        catch { return { why: "no euros" }; }
      }
      try {
        const [dollars, { entry, until }, euros] = await Promise.all([
          retry("counting the money", 90, () => balanceOf(net.dollar.contract, v.account)),
          approve(agreed),
          inEuros ? retry("asking the rate", 90, () => quote(units(o.cents)), isRefusal) : undefined,
        ]);
        // the usual reason for a no, found while the approval is still in our own hands
        if (euros != null && euros < units(o.eurCents!)) return { why: "rate moved" };
        return { entry: entry.toXdr("base64"), until, account: v.account, dollars: `${dollars}` };
      } catch (e) { return { why: isRefusal(e) ? "refused" : "no line" }; }
    },
    seal({ entry, until }, channel) {
      const approval = { entry: xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64"), until };
      // the same approval each time, for as long as it is good
      return retry("getting ready to send", 25, () => prepare(agreed, approval, channelOf(channel)), isRefusal);
    },
    whyNot(e): Why {
      if (!(e instanceof Refused)) return "no line";
      if (inEuros && e.codes.includes(REASON.belowMinimum)) return "rate moved";
      if (inEuros && e.codes.includes(REASON.outOfEuros)) return "no euros";
      console.warn(`penny: refused before sending: ${e.message} ${e.codes}`);
      return "refused";
    },
    withChannel: (fn, held) => withChannel((channel) => fn(channel.publicKey()), held),
    landed({ hash, euros }) {
      if (inEuros) leftDesk(euros ?? units(o.eurCents!));
      return {
        status: "landed", ...(hash ? { receipt: EXPLORER_URL + hash } : {}),
        ...(inEuros ? { eurCents: euros != null ? toCents(euros) : o.eurCents } : {}),
      };
    },
  };
  try { return await payOnce(o.id, book(), network, steps, tell); }
  finally {
    release();
    if (inEuros) void returnEuros(o.person.id);
  }
}

/** On a plain yes, up to the daily limit, which the account itself enforces. */
export const sendOnYes = (v: Visitor, o: Order, tell: Tell) =>
  deliver(v, o, false, (agreed) => signOnce(penny, agreed, o.id), tell);

/** True once a payment was signed, whatever became of it. */
export const begun = (id: string) => book().has(id);
/** Carries on after a restart, with what was signed before it and nothing else. */
export const carryOn = (v: Visitor, o: Order, byFace: boolean, tell: Tell) =>
  deliver(v, o, byFace, () => { throw new Error("nothing was signed for this one"); }, tell);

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
/** Makes the visitor's passkey an owner of their account. Safe to ask for again with the same passkey. */
export async function learnFace(v: Visitor, passkey: Key, id: string) {
  if (await retry("looking for the passkey", 25, () => hasPasskey(v.account, passkey))) return;
  const agreed = addPasskey(v.account, passkey);
  const approval = await signOnce(v.owner, agreed, id);
  await withChannel(async (channel) => {
    const ticket = await retry("adding a passkey", 25, () => prepare(agreed, approval, channel), isRefusal);
    const end = await carry(network, ticket);
    if (end.status !== "landed") throw new Error("could not add the passkey");
  });
}
