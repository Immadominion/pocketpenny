import type { Cents } from "../money.ts";
import type { Person } from "../people.ts";
import type { Received } from "./receive.ts";

/** One person's part of a payment. */
export type Leg = {
  person: Person; cents: Cents; eurCents?: Cents; note?: string;
  /** Their own money, on its way out to this address, which they typed themselves. It always takes a face. */
  out?: string;
  /** euros they already have. `eurCents` is what leaves, and `cents` is nothing. */
  coin?: "EUR";
};

/** The payment that was just read back and is waiting for an answer. There is only ever one. */
export type Draft = {
  /** a yes counts only when it carries this, so an old button can never approve a new payment */
  id: string;
  legs: Leg[];
  needs: "yes" | "face";
};

/** The one thing Penny still has to know before reading anything back. */
export type Open = {
  missing: "amount" | "who" | "split" | "which";
  legs: { person: Person; cents?: Cents; note?: string }[];
  /** known before we know who, or before we know how to share it */
  cents?: Cents;
  note?: string;
  /** "Did you mean Maya?" */
  guess?: Person;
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
  into?: { chat: string; from: string; account?: string };
};

export type Account = {
  balance: Cents;
  dailyLimit: Cents;
  /** sent today on a plain yes */
  sentToday: Cents;
  /** euros per dollar, in millionths, after the desk's cut */
  rateMicros: number;
  /** the most test euros that could land right now */
  euroRoom?: Cents;
  draft: Draft | null;
  open: Open | null;
  sent: Sent[];
  /** somebody with money of their own: they can add to it, and they pick who they pay */
  member?: boolean;
  /** euros they were paid. They can only be taken out. */
  euros?: Cents;
  /** the most one person can get at once */
  most?: Cents;
  /** the least one person can get at once, and how many payments go out in a day. Each one costs us a fee. */
  least?: Cents;
  aDay?: number;
  /** what other people paid in here */
  got?: Received[];
  /** this chat has nowhere to ask for a face, so the daily limit is the most it can send */
  noFace?: boolean;
  /** counts up, so every read-back gets its own id */
  seq: number;
};

export type Outcome = {
  account: Account;
  /** what Penny says, in order. If a payment is waiting, the last line is the one that asks about it. */
  say: string[];
  /** approved just now: these go out */
  pay?: Sent[];
};

export const newAccount = (a: Pick<Account, "balance" | "rateMicros"> & Partial<Account>): Account => ({
  dailyLimit: 5_000, sentToday: 0, draft: null, open: null, sent: [], seq: 0, ...a,
});
