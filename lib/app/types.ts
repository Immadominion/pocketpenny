/* What the page and the server say to each other. The rules for it are in FLOW.md. */

import type { Handle, AppId } from "../handles.ts";
import type { Look, Tag } from "../looks.ts";
import type { Cents } from "../money.ts";

/** What a payment was for, in their own voice. Only they can see or hear it. */
export type Said = { words: string; tag: Tag; seconds: number; wave: number[]; voice?: true };
export type TextLine = { id: number; kind: "text"; from: "me" | "pennywise"; text: string; asks?: string; via?: string; key?: string };
export type MoneyLine = {
  id: number; kind: "money"; dir: "out" | "in"; name: string; cents: Cents; eurCents?: Cents; note?: string;
  /** "held": set aside until somebody claims it. "back": it was not, and it is theirs again. */
  status: "held" | "back" | "going" | "unsure" | "landed" | "failed";
  receipt?: string; coin?: "EUR"; outside?: true;
  at?: number; person?: string; to?: Handle; said?: Said;
};
export type Line = TextLine | MoneyLine;
export type Leg = { name: string; cents: Cents; eurCents?: Cents; coin?: "EUR"; note?: string; out?: string; person?: string; look?: Look; to?: Handle };
export type Waiting = { id: string; needs: "yes" | "face"; legs: Leg[] };
/** Money of theirs that is waiting for somebody. `code` is the end of the link for them. */
export type Held = { id: string; to: Handle; cents: Cents; note?: string; at: number; until: number; code: string; told?: true };
export type Friend = { id: string; name: string; look: Look; handle?: Handle; /** they gave themselves that name. Before they can be paid by it, we ask what they are called here */ given?: true };
export type Me = { name: string; coin: "USD" | "EUR"; ready: boolean; /** they had their practice money */ practised: boolean; euros: Cents; people: Friend[]; handles: Handle[]; look: Look };
export type Claim = { from: string; look: Look; by?: Handle; cents: Cents; note?: string; to: Handle; state: "waiting" | "gone" };
/** how an address can be shown to be theirs: Google says so, or a code in the mail */
export type MailWays = { google: boolean; code: boolean };
export type View = {
  balance: Cents; dailyLimit: Cents; waiting: Waiting | null; lines: Line[]; moving: boolean; linked?: string;
  me: Me; apps: AppId[]; held: Held[]; claim?: Claim;
  /** the bot's name, when we are on Telegram, and our number for whoever was invited there */
  telegram?: string; imessage?: string; email?: MailWays; invitation?: { from?: string; spent?: true };
  /** the username that the link they came by says is theirs */
  offered?: Handle;
};
/** What a page may know that nobody is signed in on. */
export type Guest = {
  invited: boolean; from?: string; spent?: boolean; closed?: boolean; /** only for a few seconds, while the server starts */ soon?: true; open: boolean; apps: AppId[]; telegram?: string; email?: MailWays;
  proved?: Handle; here?: string; claim?: Claim; waiting?: { from: string; look: Look; by?: Handle; cents: Cents; note?: string }[];
};
export type Invited = { code: string; name: string; until: number };
export type Code = { code: string; until: number };
