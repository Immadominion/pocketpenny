import type { Handle } from "../handles.ts";
import type { Cents } from "../money.ts";
import type { Person } from "../people.ts";
import type { Received } from "./receive.ts";

/** how often a payment goes again by itself */
export type Every = "week" | "month";

/** One person's part of a payment. */
export type Leg = {
  person: Person; cents: Cents; eurCents?: Cents; note?: string;
  /** Their own money, on its way out to this address, which they typed themselves. It always takes a face. */
  out?: string;
  /** euros they already have. `eurCents` is what leaves, and `cents` is nothing. */
  coin?: "EUR";
  /** It is for whoever has this username, who is not here yet. A yes only sets it aside. `code` is for the link to it. */
  to?: Handle;
  code?: string;
  /** they were asked for it, and this pays that */
  ask?: string;
  /** a yes to this one is a yes to the same again, every week or month, until they stop it */
  every?: Every;
};

/** Money that was sent to somebody who is not here yet. It has not moved: it is still in the sender's own account, and set aside. */
export type Held = {
  id: string;
  to: Handle;
  /** what the app calls that account for good, when it told us. Then a name that changes hands takes nothing along */
  uid?: string;
  cents: Cents;
  note?: string;
  at: number;
  /** after this it is simply theirs again */
  until: number;
  /** leads to it from a link. It opens nothing: only whoever has that username can claim. */
  code: string;
  /** the chat it was approved in, which hears how it ends */
  via?: string;
  /** we told them ourselves */
  told?: true;
  /** Somebody claimed it and the payment did not get through. It waits for them and for nobody else, and goes when they next look, but not before `next`. */
  claimed?: { chat: string; tries: number; next: number };
};

/** The payment that was just read back and is waiting for an answer. There is only ever one. */
export type Draft = {
  /** a yes counts only when it carries this, so an old button can never approve a new payment */
  id: string;
  legs: Leg[];
  needs: "yes" | "face";
  /** they said it in dollars, so a plain number about it is dollars, too */
  dollars?: true;
};

/** The one thing still missing before anything can be read back. */
export type Open = {
  missing: "amount" | "who" | "split" | "which";
  legs: { person: Person; cents?: Cents; note?: string }[];
  /** known before we know who, or before we know how to share it */
  cents?: Cents;
  note?: string;
  /** "Did you mean Maya?" */
  guess?: Person;
  /** as in the draft */
  dollars?: true;
};

export type Sent = Leg & {
  id: string;
  at: number;
  /** "unsure" means it left us and we have not heard back: it may still land */
  status: "going" | "unsure" | "landed" | "failed";
  /** approved with Face ID, so it does not use up the daily limit */
  face: boolean;
  receipt?: string;
  /** when it goes to a real person: the chat on this server that gets it, who they hear it is from,
      and their account, written down before anything is signed */
  into?: { chat: string; from: string; account?: string; /** they do not know the sender yet, and will once it lands */ meet?: true };
  /** it was set aside before, and is again if this does not get through */
  held?: Held;
};

export type Account = {
  balance: Cents;
  dailyLimit: Cents;
  /** sent today on a plain yes */
  sentToday: Cents;
  /** euros per dollar, in millionths, after the desk's cut */
  rateMicros: number;
  draft: Draft | null;
  open: Open | null;
  sent: Sent[];
  /** Set aside, oldest first. It is not in `balance` anymore, and counts in `sentToday` for as long as it is here. */
  held: Held[];
  /** euros they were paid. They can only be taken out. */
  euros: Cents;
  /** Put by. It is still in their account, and not in `balance`, so nothing spends it until they take it out again. */
  jar: Cents;
  /** put by and lent out, so it is not in their account. Only for telling them */
  earning?: Cents;
  /** what is missing to the next whole dollar is saved with every payment */
  roundUp?: boolean;
  /** what "tip" sends, once they picked it */
  usual?: Cents;
  /** the most one person can get at once */
  most?: Cents;
  /** how many payments go out in a day. Each one costs us a fee. */
  aDay?: number;
  /** what other people paid in here */
  got: Received[];
  /** counts up, so every read-back gets its own id */
  seq: number;
};

export type Outcome = {
  account: Account;
  /** the answer, in order. If a payment is waiting, the last line is the one that asks about it. */
  say: string[];
  /** approved just now: these go out */
  pay?: Sent[];
  /** approved just now: this one is set aside */
  held?: Held;
};

export const newAccount = (a: Partial<Account> = {}): Account => ({
  balance: 0, euros: 0, jar: 0, dailyLimit: 5_000, sentToday: 0, rateMicros: 0, draft: null, open: null, sent: [], held: [], got: [], seq: 0, ...a,
});
