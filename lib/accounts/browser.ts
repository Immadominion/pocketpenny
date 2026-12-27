/* What a browser holds on to for us, and who may speak for it. Every word in a cookie of ours
   is out of reach for a page: only the server ever sees it. */

import type { NextRequest, NextResponse } from "next/server";
import { whoIsAsking } from "./address.ts";
import { KEY_DAYS } from "./members.ts";
import { often } from "./often.ts";
import { TICKET_FOR } from "./proofs.ts";

const secure = (req: NextRequest) => (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol).startsWith("https");
/** A passkey shown this long ago still counts for what lets something new in, when that goes by another site or by mail. */
export const LATELY = 20 * 60_000;
/** "": the word that lets them in. "in": a ticket, that they logged in and have no account yet. "code": which mail they are waiting for. "back": what they left with for another app. */
const LASTS = { "": KEY_DAYS * 86_400, in: TICKET_FOR / 1_000, code: 600, back: 600 } as const;
type Which = keyof typeof LASTS;
/** With that beginning a browser takes the cookie from this address alone, so no site beside ours can put its own in. It needs https, which your own machine does not have. */
const named = (req: NextRequest, which: Which) => `${secure(req) ? "__Host-" : ""}pennywise${which && `-${which}`}`;

export const heldBy = (req: NextRequest, which: Which = "") => req.cookies.get(named(req, which))?.value;
/** Nothing to hold takes it away. A browser only drops one when told the same way it was given. */
export function hold(req: NextRequest, res: NextResponse, which: Which, word: string | null) {
  // anything but a plain http visit, which only happens on your own machine or network
  res.cookies.set(named(req, which), word ?? "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: word ? LASTS[which] : 0, secure: secure(req) });
}

const known = often(20, 60_000), unknown = often(300, 60_000);
/** Everything somebody without an account may ask. One address gets a few tries a minute.
    With nobody to say who is asking, everybody counts as one, and gets more room. */
export function tooMany(req: NextRequest): boolean {
  const who = whoIsAsking(req.headers);
  return who ? known(who) : unknown("");
}
const newcomers = often(30, 86_400_000), strangers = often(100, 86_400_000);
/** Every account costs us something, so one address opens so many a day. A phone company can have a lot of people behind one.
    `full` only looks. `count` is for once an account was opened, so a try that went wrong takes nobody's place. */
export function newHere(req: NextRequest) {
  const who = whoIsAsking(req.headers), of = who ? newcomers : strangers;
  return { full: of.full(who ?? ""), count: () => void of(who ?? "") };
}
export const asker = (req: NextRequest) => whoIsAsking(req.headers) ?? "";

/** Only our own page may speak for somebody. A page somewhere else cannot set either of these host headers. */
export function fromHere(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  return host !== "" && (host === req.headers.get("host") || host === req.headers.get("x-forwarded-host"));
}
