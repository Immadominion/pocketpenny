/* One payment to one person, from an approved read-back to its end. */

import { xdr } from "@stellar/stellar-sdk";
import type { Cents } from "../money.ts";
import type { Person } from "../people.ts";
import { EXPLORER_URL } from "../site.ts";
import { book, channelOf, penny, retry, withChannel } from "./channels.ts";
import { carry } from "./courier.ts";
import { net } from "./network.ts";
import { payOnce, type Result, type Steps, type Tell, type Why } from "./once.ts";
import { shop, type Way } from "./shop.ts";
import {
  REASON, Refused, addPasskey, askFor, balanceOf, dryRun, faceSignature, hasPasskey, moveEuros, network, prepare, sendDollars, sendEuros, toCents, units, type Approval,
} from "./stellar.ts";
import { signedWith, type Agreed, type Key, type Signer } from "./signing.ts";
import { MEMBERS } from "../mode.ts";
import { addressOf, type Visitor } from "./treasury.ts";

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
  /** euros the sender already has. Then `eurCents` is what leaves, and no dollars do. */
  coin?: "EUR";
};
/** All an account needs to pay is its address. Whoever approves has the key. */
type From = { account: string };

class RateMoved extends Error {}
const turns = (o: Order) => o.eurCents != null && !o.coin;
const isRefusal = (e: unknown) => e instanceof Refused;

/** What a payment's euros cost right now. Throws when they are fewer than was promised. */
async function wayFor(o: Order): Promise<Way> {
  const way = await retry("asking the rate", 90, () => shop.way(units(o.cents)), isRefusal);
  if (way.euros < units(o.eurCents!)) throw new RateMoved();
  return way;
}
async function agreedFor(v: From, o: Order, byFace: boolean): Promise<Agreed> {
  if (MEMBERS && !o.to) throw new Error("a payment to nobody");
  const to = o.to ?? addressOf(o.person.id);
  if (o.coin) return moveEuros(v.account, to, units(o.eurCents!));
  if (!turns(o)) return sendDollars(v.account, to, units(o.cents), byFace);
  return sendEuros(v.account, to, units(o.cents), units(o.eurCents!), byFace, (await wayFor(o)).route);
}

/** Asks until the network answers, then signs once. A second signature could outlive the first and pay twice. */
async function signOnce(signer: Signer, agreed: Agreed, id: string): Promise<Approval> {
  const draft = await retry("asking what to sign", 90, () => askFor(agreed, id));
  return { entry: draft.signedBy(signer, await signer.sign(draft.digest)), until: draft.until };
}

function whyNot(e: unknown, o: Order): Why {
  if (e instanceof RateMoved) return "rate moved";
  if (!(e instanceof Refused)) return "no line";
  const said = (...codes: number[]) => turns(o) && codes.some((c) => e.codes.includes(c));
  if (said(REASON.belowMinimum)) return "rate moved";
  if (said(REASON.outOfEuros, REASON.noPrice, REASON.stalePrice, REASON.belowPublicPrice)) return "no euros";
  console.warn(`penny: refused before sending: ${e.message} ${e.codes}`);
  return "refused";
}

/** Pays, or carries on with a payment that was already under way. `approve` is only called for a payment nobody has signed yet. */
async function deliver(v: From, o: Order, approve: () => Promise<Approval>, tell: Tell): Promise<Result> {
  let release = () => {};
  const steps: Steps = {
    async approve() {
      if (turns(o)) {
        try { release = await shop.hold(units(o.eurCents!)); }
        catch { return { why: "no euros" }; }
      }
      try {
        // the usual reasons for a no are found here, while the approval is still in our own hands
        const [held, { entry, until }] = await Promise.all([
          retry("counting the money", 90, () => balanceOf(o.coin ? net.euro.contract : net.dollar.contract, v.account)),
          approve(),
        ]);
        return { entry: entry.toXdr("base64"), until, account: v.account, dollars: `${held}`, ...(o.coin ? { coin: o.coin } : {}) };
      } catch (e) { return { why: whyNot(e, o) }; }
    },
    seal({ entry, until }, channel) {
      const approval = { entry: xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64"), until };
      // the same approval each time, for as long as it is good
      return retry("getting ready to send", 25, () => prepare(approval, channelOf(channel)), isRefusal);
    },
    whyNot: (e) => whyNot(e, o),
    withChannel: (fn, held) => withChannel((channel) => fn(channel.publicKey()), held),
    landed({ hash, euros }) {
      if (turns(o)) shop.gone(euros ?? units(o.eurCents!));
      return {
        status: "landed", ...(hash ? { receipt: EXPLORER_URL + hash } : {}),
        ...(turns(o) ? { eurCents: euros != null ? toCents(euros) : o.eurCents } : {}),
      };
    },
  };
  try { return await payOnce(o.id, book(), network, steps, tell); }
  finally {
    release();
    if (turns(o) && !o.to) shop.after(o.person.id);
  }
}

/** On a plain yes, up to the daily limit, which the account itself enforces. */
export const sendOnYes = (v: From, o: Order, tell: Tell) =>
  deliver(v, o, async () => signOnce(penny, await agreedFor(v, o, false), o.id), tell);

/** True once a payment was signed, whatever became of it. */
export const begun = (id: string) => book().has(id);
/** Carries on after a restart, with what was signed before it and nothing else. */
export const carryOn = (v: From, o: Order, tell: Tell) =>
  deliver(v, o, () => { throw new Error("nothing was signed for this one"); }, tell);

/** Whether the coins could go to an address somebody typed. Asks the network, and sends nothing. */
export async function canReceive(v: From, to: string, coin?: "EUR"): Promise<boolean> {
  try { await dryRun((coin ? moveEuros(v.account, to, 1n) : sendDollars(v.account, to, 1n, true)).op); return true; }
  catch (e) { if (isRefusal(e)) return false; throw e; }
}

// ---------- Face ID ----------

export type Challenge = { challenge: string; send(answer: FaceAnswer, tell: Tell): Promise<Result> };
export type FaceAnswer = { authenticatorData: string; clientDataJSON: string; signature: string };

/** The 32 bytes the visitor's passkey signs. They stand for this one payment and run out in about a minute. */
export async function challengeFor(v: From, o: Order, passkey: Key): Promise<Challenge> {
  const draft = await askFor(await agreedFor(v, o, true), o.id);
  const challenge = Buffer.from(draft.digest).toString("base64url");
  return {
    challenge,
    async send(answer, tell) {
      let approval: Approval;
      // nonsense and other people's passkeys are turned away before they take anyone's turn
      const [authenticatorData, clientData, der] = [answer.authenticatorData, answer.clientDataJSON, answer.signature].map((x) => Buffer.from(x, "base64url"));
      if (!signedWith(passkey.publicKey, challenge, { authenticatorData, clientData, der })) return { status: "failed", why: "refused" };
      try { approval = { entry: draft.signedBy(passkey, faceSignature(answer)), until: draft.until }; }
      catch { return { status: "failed", why: "refused" }; }
      return deliver(v, o, async () => { if (turns(o)) await wayFor(o); return approval; }, tell);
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
/** Test site only: makes the visitor's passkey an owner of their account. Safe to ask for again with the same passkey. */
export async function learnFace(v: Visitor, passkey: Key, id: string) {
  if (await retry("looking for the passkey", 25, () => hasPasskey(v.account, passkey))) return;
  const approval = await signOnce(v.owner!, addPasskey(v.account, passkey), id);
  await withChannel(async (channel) => {
    const ticket = await retry("adding a passkey", 25, () => prepare(approval, channel), isRefusal);
    const end = await carry(network, ticket);
    if (end.status !== "landed") throw new Error("could not add the passkey");
  });
}
