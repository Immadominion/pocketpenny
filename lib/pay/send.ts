/* One payment to one person, from an approved read-back to its end. */

import { randomUUID } from "node:crypto";
import { xdr } from "@stellar/stellar-sdk";
import type { Cents } from "../money.ts";
import { EXPLORER_URL } from "../site.ts";
import { book, channelOf, helper, retry, withChannel } from "./channels.ts";
import { wayToEuros, type Way } from "./euros.ts";
import { net } from "./network.ts";
import { payOnce, type Result, type Steps, type Tell, type Why } from "./once.ts";
import {
  FACE_RULE, HELPER_RULE, REASON, Refused, addKey, askFor, askUntil, balanceOf, carryOut, changeLimit, dryRun, faceSignature, helped, letHelp, limitOn, moveEuros, network, prepare, ruleOf, sendDollars, sendEuros, toCents, units, type Approval,
} from "./stellar.ts";
import { signedWith, type Agreed, type Key, type Signer } from "./signing.ts";

export type { Result, Tell };
export type Order = {
  /** never used for another payment: the network refuses a second one that carries it */
  id: string;
  /** the account it goes to */
  to: string;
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
  const way = await retry("asking the rate", 90, () => wayToEuros(units(o.cents)), isRefusal);
  if (way.euros < units(o.eurCents!)) throw new RateMoved();
  return way;
}
/** `face`: the rule of the passkey that approves it. Without one it is our own key, which can only send dollars. */
async function agreedFor(v: From, o: Order, face?: number): Promise<Agreed> {
  const { to } = o;
  if (o.coin) return moveEuros(v.account, to, units(o.eurCents!), face);
  if (!turns(o)) return sendDollars(v.account, to, units(o.cents), face ?? HELPER_RULE);
  return sendEuros(v.account, to, units(o.cents), units(o.eurCents!), (await wayFor(o)).route, face);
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
  console.warn(`pocketpenny: refused before sending: ${e.message} ${e.codes}`);
  return "refused";
}

/** Pays, or carries on with a payment that was already under way. `approve` is only called for a payment nobody has signed yet. */
async function deliver(v: From, o: Order, approve: () => Promise<Approval>, tell: Tell): Promise<Result> {
  const steps: Steps = {
    async approve() {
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
      return {
        status: "landed", ...(hash ? { receipt: EXPLORER_URL + hash } : {}),
        ...(turns(o) ? { eurCents: euros != null ? toCents(euros) : o.eurCents } : {}),
      };
    },
  };
  return payOnce(o.id, book(), network, steps, tell);
}

/** On a plain yes: dollars, up to the daily limit, which the account itself enforces. */
export const sendOnYes = (v: From, o: Order, tell: Tell) =>
  deliver(v, o, async () => signOnce(helper, await agreedFor(v, o), o.id), tell);

/** True once a payment was signed, whatever became of it. */
export const begun = (id: string) => book().has(id);
/** Carries on after a restart, with what was signed before it and nothing else. */
export const carryOn = (v: From, o: Order, tell: Tell) =>
  deliver(v, o, () => { throw new Error("nothing was signed for this one"); }, tell);

/** Whether the coins could go to an address somebody typed. Asks the network, and sends nothing. */
export async function canReceive(v: From, to: string, coin?: "EUR"): Promise<boolean> {
  try { await dryRun((coin ? moveEuros(v.account, to, 1n) : sendDollars(v.account, to, 1n, FACE_RULE)).op); return true; }
  catch (e) { if (isRefusal(e)) return false; throw e; }
}

// ---------- Face ID ----------

export type Challenge = { challenge: string; send(answer: FaceAnswer, tell: Tell): Promise<Result> };
export type FaceAnswer = { authenticatorData: string; clientDataJSON: string; signature: string };

export const ruleFor = (passkey: Key) => passkey.rule ?? FACE_RULE;
/** The 32 bytes their passkey signs. They stand for this one payment and run out in about a minute. */
export async function challengeFor(v: From, o: Order, passkey: Key): Promise<Challenge> {
  const { challenge, signed } = await askTheirFace(await agreedFor(v, o, ruleFor(passkey)), o.id, passkey);
  return {
    challenge,
    async send(answer, tell) {
      const approval = signed(answer);
      if (!approval) return { status: "failed", why: "refused" };
      return deliver(v, o, async () => { if (turns(o)) await wayFor(o); return approval; }, tell);
    },
  };
}
/** What their passkey has to sign, and the approval that makes. None when it was not theirs, or nonsense: that is turned away before it takes anyone's turn. */
async function askTheirFace(agreed: Agreed, id: string, passkey: Key) {
  return forFace(await retry("asking what to sign", 60, () => askFor(agreed, id), isRefusal), passkey);
}
function forFace(draft: Awaited<ReturnType<typeof askFor>>, passkey: Key) {
  const challenge = Buffer.from(draft.digest).toString("base64url");
  return {
    challenge,
    signed(answer: FaceAnswer): Approval | undefined {
      const [authenticatorData, clientData, der] = [answer.authenticatorData, answer.clientDataJSON, answer.signature].map((x) => Buffer.from(x, "base64url"));
      if (!signedWith(passkey.publicKey, challenge, { authenticatorData, clientData, der })) return;
      try { return { entry: draft.signedBy(passkey, faceSignature(answer)), until: draft.until }; } catch { return; }
    },
  };
}

// ---------- a new account ----------

/** About ten minutes: they still have to press, and the account has to be there first. */
const TO_BEGIN = 120;
export const beginBy = async (): Promise<number> => (await retry("asking the time", 20, () => network.ledger())) + TO_BEGIN;
/** The first thing a new passkey signs: that our key may send its account's dollars, up to the daily limit. That it could sign is also how we know it works.
    Everything in it follows from the passkey and `until`, so nothing has to be remembered while they press. */
export function beginning(account: string, limit: Cents, until: number, passkey: Key): { question: string; yes(answer: FaceAnswer): string | undefined } {
  const { challenge, signed } = forFace(askUntil(letHelp(account, helper, units(limit)), `begin ${account}`, until), passkey);
  return { question: challenge, yes: (answer) => signed(answer)?.entry.toXdr("base64") };
}
/** The same approval, read back from where it was written down. */
export function readBegin(begin: string): Approval {
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(begin, "base64");
  if (entry.credentials.type !== "sorobanCredentialsAddressV2") throw new Error("wrong kind of approval");
  return { entry, until: entry.credentials.addressV2.signatureExpirationLedger };
}

// ---------- the daily limit ----------

/** The network only takes a limit above nothing. This is a hundred-thousandth of a cent. */
const NOTHING = 1n;
/** What a plain yes may send in a day, on this account. The network keeps to it, so nobody who has our key gets around it. */
export const limitOf = async ({ account }: From): Promise<Cents> => toCents(await retry("asking for a limit", 30, () => limitOn(account), isRefusal));
export type Change = { challenge: string; set(answer: FaceAnswer): Promise<boolean> };
/** Up or down, it takes their passkey, and it is good once and for about a minute. */
export const limitFor = async ({ account }: From, cents: Cents, passkey: Key): Promise<Change> =>
  changed(await changeLimit(account, helper, units(cents) || NOTHING, ruleFor(passkey)), passkey);
/** Something about their account that only a passkey of theirs may change. */
export async function changed(agreed: Agreed, passkey: Key): Promise<Change> {
  const { challenge, signed } = await askTheirFace(agreed, `change ${randomUUID()}`, passkey);
  return {
    challenge,
    async set(answer) {
      const approval = signed(answer);
      if (!approval) return false;
      await withChannel((channel) => carryOut(approval, channel));
      return true;
    },
  };
}

// ---------- a key for another device ----------

/** Another device's own key on this account. Null when our own key has no rule there yet: the second one is meant for that. */
export const keyFor = async ({ account }: From, more: Key, passkey: Key): Promise<Change | null> =>
  (await retry("asking about an account", 30, () => helped(account), isRefusal)) ? changed(addKey(account, more, ruleFor(passkey)), passkey) : null;
/** Which rule it got. A server can be a little behind, so it is asked for a while. `after` is the last one we know of. */
export const ruleOn = ({ account }: From, key: Key, after?: number): Promise<number | undefined> => retry("asking for a rule", 20, async () => {
  const rule = await ruleOf(account, key, after);
  if (rule === undefined) throw new Error("it is not there yet");
  return rule;
}, isRefusal).catch(() => undefined);

/** The last 65 bytes of the key a browser hands over are the key itself. */
export function passkeyFrom(spki: string, rule?: number): Key {
  const der = Buffer.from(spki, "base64url");
  const publicKey = der.subarray(-65);
  if (der.length !== 91 || publicKey[0] !== 4) throw new Error("not a passkey we can use");
  return { verifier: net.passkeyVerifier, publicKey, ...(rule ? { rule } : {}) };
}
