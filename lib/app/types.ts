/* What the page and the server say to each other. The rules for it are in docs/FLOW.md. */

import type { Handle, AppId } from "../handles.ts";
import type { GoalThing, Look, Tag } from "../looks.ts";
import type { Cents } from "../money.ts";

export type Every = "week" | "month";
/** A friend asks them for money. */
export type Asked = { id: string; person: string; name: string; look: Look; cents: Cents; note?: string; at: number };
/** They ask somebody. Nobody in it: it is a link, and `paid` is how many paid it. */
export type Asking = { id: string; person?: string; name?: string; look?: Look; cents: Cents; note?: string; at: number; until: number; paid: number };
/** What a link for being paid says. `person`: they know each other. No amount: it is just the way to them. */
export type AskLink = { id: string; from: string; look: Look; cents?: Cents; note?: string; person?: string; mine?: true; /** they paid it */ paid?: true; spent?: undefined } | { spent: true };
/** Something they save for. It is a name on a part of what they put by. */
export type Goal = { id: string; name: string; thing: GoalThing; cents: Cents; target?: Cents };
/** What goes in by itself, and into which goal. No goal: it is just put by. */
export type Savings = {
  /** all of it: `waiting` is still in their account, and `earning` is lent out */
  cents: Cents; waiting: Cents; earning: Cents;
  /** what `earning` is and what it has made so far, in dollars to the last digit, so it can be seen growing */
  exact: number; made: number;
  /** what it pays in a year right now, in hundredths of a percent. Null: we do not know */
  rate: number | null;
  /** what can still start earning. Nothing while it takes no money, or once they have the most there */
  room: Cents;
  /** some of it is on its way in or out */
  moving?: "in" | "out";
  goals: Goal[];
  roundUp: { on: boolean; goal?: string };
  every?: { cents: Cents; every: Every; next: number; goal?: string; why?: string };
  share?: { percent: number; goal?: string };
};
export type Repeat = { id: string; person: string; name: string; look: Look; cents: Cents; note?: string; every: Every; next: number; why?: string };
/** What a payment was for, in their own voice. Only they can see or hear it. */
export type Said = { words: string; tag: Tag; seconds: number; wave: number[]; voice?: true };
export type TextLine = { id: number; kind: "text"; from: "me" | "pennywise"; text: string; asks?: string; via?: string; key?: string };
export type MoneyLine = {
  id: number; kind: "money"; dir: "out" | "in"; name: string; cents: Cents; eurCents?: Cents; note?: string;
  /** "held": set aside until somebody claims it. "back": it was not, and it is theirs again. */
  status: "held" | "back" | "going" | "unsure" | "landed" | "failed";
  receipt?: string; coin?: "EUR"; outside?: true;
  at?: number; person?: string; to?: Handle; said?: Said; /** what was put by along with it */ saved?: Cents;
};
/** Into savings, or below nothing: back out of them. `itself`: nobody pressed anything */
export type SavedLine = { id: number; kind: "saved"; cents: Cents; at: number; goal?: string; itself?: true };
export type Line = TextLine | MoneyLine | SavedLine;
export type Leg = { name: string; cents: Cents; eurCents?: Cents; coin?: "EUR"; note?: string; out?: string; person?: string; look?: Look; to?: Handle; every?: Every };
export type Waiting = { id: string; needs: "yes" | "face"; legs: Leg[] };
/** Money of theirs that is waiting for somebody. `code` is the end of the link for them. */
export type Held = { id: string; to: Handle; cents: Cents; note?: string; at: number; until: number; code: string; told?: true };
export type Friend = { id: string; name: string; look: Look; handle?: Handle; /** they gave themselves that name. Before they can be paid by it, we ask what they are called here */ given?: true };
export type Me = { name: string; coin: "USD" | "EUR"; ready: boolean; /** they had their practice money */ practised: boolean; /** ways to add money they want to hear of */ wants: ("bank" | "card" | "apple" | "google")[]; /** the X of theirs whose posts can pay */ posts?: string; /** the one that could */ canPost?: string; /** and up to how much a day */ postsUpTo: Cents; /** what "tip" sends without an amount */ usual: Cents; /** that came on by itself, and they have not seen it yet */ newPosts?: true; /** why the last one paid nobody */ unpaid?: string; euros: Cents; people: Friend[]; handles: Handle[]; look: Look;
  /** the numbers they pay with. "off": wrong too often, until they pick others */ pin?: "on" | "off"; /** what they log in with */ logins: Handle[]; /** the passkeys that move their money */ keys: { id: string; at: number }[]; /** They said that every one of them is gone. From then on a login is enough for what a yes can do */ lost?: number };
export type Claim = { from: string; look: Look; by?: Handle; cents: Cents; note?: string; to: Handle; state: "waiting" | "gone" };
/** how an address can be shown to be theirs: Google says so, or a code in the mail */
export type MailWays = { google: boolean; code: boolean };
export type View = {
  balance: Cents; dailyLimit: Cents; waiting: Waiting | null; lines: Line[]; moving: boolean; linked?: string; /** which chat app that is in */ linkedIn?: "telegram" | "imessage";
  me: Me; /** their passkey was shown in this browser. Until then it is only for looking */ unlocked: boolean; apps: AppId[]; /** where they can log in */ doors: AppId[]; held: Held[]; claim?: Claim;
  asks: Asked[]; asking: Asking[]; asked?: AskLink; savings: Savings; repeats: Repeat[];
  /** money of another kind came in, and what it comes to in dollars. They swap it before they can spend it */
  swap?: { much: string; cents: Cents };
  /** the bot's name, when we are on Telegram, and our number when we are on iMessage */
  telegram?: string; imessage?: string; /** what Penny is called on X, while posts can pay */ x?: string; /** for whoever runs this: her account there */ penny?: { name?: string; lost?: true };
  /** nobody new fits just now */ full?: true; /** for whoever runs this: how many more fit, how many found it full, and where to send more */ seats?: { left: number; missed: number; fill: string };
  email?: MailWays; invitation?: { from?: string; spent?: true };
  /** the username that the link they came by says is theirs */
  offered?: Handle;
};
/** What a page may know that nobody is signed in on. */
export type Guest = {
  invited: boolean; from?: string; spent?: boolean; closed?: boolean; /** only for a few seconds, while the server starts */ soon?: true; open: boolean; apps: AppId[]; doors: AppId[]; telegram?: string; email?: MailWays;
  /** they logged in, and no account is theirs yet */ login?: Handle; /** the usernames that are theirs, from logging in and from our bot */ proved: Handle[]; here?: string; claim?: Claim; asked?: AskLink; waiting: { from: string; look: Look; by?: Handle; cents: Cents; note?: string; until?: number }[];
};
export type Invited = { code: string; name: string; until: number };
export type Code = { code: string; until: number };
