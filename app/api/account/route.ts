/* The one door the app talks to. Nobody has a chat before they have an account, and
   the cookie holds a word that lets this browser in. */

import { NextResponse, type NextRequest } from "next/server";
import { isBusy, type Member } from "@/lib/accounts/accounts";
import { whoIsAsking } from "@/lib/accounts/address";
import { accounts, members } from "@/lib/accounts/live";
import { isNo, KEY_DAYS, type Guest } from "@/lib/accounts/members";
import { smallBody } from "@/lib/body";
import { imessageNumber } from "@/lib/imessage/live";
import { REAL } from "@/lib/mode";
import type { FaceAnswer } from "@/lib/pay/send";
import { SITE_URL } from "@/lib/site";
import { telegramName } from "@/lib/telegram/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 12_000;
const HEADERS = { "Cache-Control": "no-store" };
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined);
const secure = (req: NextRequest) => (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol).startsWith("https");
/** With that beginning a browser takes the cookie from this address alone, so no site beside ours can put its own in. It needs https, which your own machine does not have. */
const cookie = (req: NextRequest) => (secure(req) ? "__Host-pennywise" : "pennywise");
const wordOf = (req: NextRequest) => req.cookies.get(cookie(req))?.value;

const tries = new Map<string, number[]>();
/** Everything somebody without an account may ask. One address gets a few tries a minute. */
function tooMany(req: NextRequest) {
  // with nobody to say who is asking, everybody counts as one, and gets more room
  const who = whoIsAsking(req.headers) ?? "", most = who ? 20 : 300, now = Date.now(), times = (tries.get(who) ?? []).filter((t) => now - t < 60_000);
  if (tries.size > 5_000) tries.clear();
  if (times.length >= most) return true;
  tries.set(who, [...times, now]);
  return false;
}

/** Only our own page may speak for somebody. A page somewhere else cannot set either of these host headers. */
function fromHere(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  return host !== "" && (host === req.headers.get("host") || host === req.headers.get("x-forwarded-host"));
}

function answer(req: NextRequest, s: Member | undefined, extra: object = {}, word = wordOf(req)) {
  // in a header, because hosts write addresses down, and this opens an account
  const code = str(req.headers.get("x-invitation"), 60), from = code ? members().from(code, !s) : undefined;
  const invitation = code ? { invitation: from ? { from: from.from } : { spent: true } } : {};
  // our number is only told to somebody who came with the invitation to iMessage
  const imessage = req.nextUrl.searchParams.has("imessage") ? imessageNumber() : undefined;
  const body = s
    ? { ...members().view(s), telegram: telegramName(), imessage, ...invitation, ...extra }
    : { guest: { invited: !!from, from: from?.from, spent: !!code && !from, closed: !members().room() }, ...extra } satisfies Guest;
  const res = NextResponse.json(body, { headers: HEADERS });
  // anything but a plain http visit, which only happens on your own machine or network
  if (s && word) res.cookies.set(cookie(req), word, { httpOnly: true, sameSite: "lax", path: "/", maxAge: KEY_DAYS * 86_400, secure: secure(req) });
  return res;
}

export function GET(req: NextRequest) {
  const s = members().byKey(wordOf(req));
  if (s) {
    accounts().warmUp();
    // behind the reply: what came in is told the next time the page asks
    void members().fetch(s, req.nextUrl.searchParams.has("watch") ? 4_000 : 10_000).catch((e) => console.warn(`pennywise: looking for money: ${(e as Error).message}`));
  }
  return answer(req, s);
}

const signed = (a: unknown): FaceAnswer => {
  const o = (a ?? {}) as Record<string, unknown>;
  return { authenticatorData: str(o.authenticatorData, 2_000) ?? "", clientDataJSON: str(o.clientDataJSON, 2_000) ?? "", signature: str(o.signature, 200) ?? "" };
};
const coinOf = (v: unknown) => (v === "EUR" ? "EUR" : "USD") as "USD" | "EUR";
type Body = Record<string, unknown>;

export async function POST(req: NextRequest) {
  if (!fromHere(req)) return no(403, "not from here");
  const raw = await smallBody(req, MAX_BODY);
  if (raw == null) return no(413, "too long");
  let body: Body;
  try { body = JSON.parse(raw); } catch { return no(400, "not understood"); }
  if (!body || typeof body !== "object") return no(400, "not understood");

  const s = members().byKey(wordOf(req));
  try { return s ? await inside(req, s, body) : await atTheDoor(req, body); }
  catch (e) {
    // these are for their eyes, in our words
    if (isNo(e)) return no(422, e.message);
    if (isBusy(e)) return no(429, "busy");
    console.error("pennywise:", e);
    return no(503, "failed");
  }
}

/** What somebody may ask before we know who they are. */
async function atTheDoor(req: NextRequest, body: Body) {
  const m = members(), origin = req.headers.get("origin")!;
  if (tooMany(req)) return no(429, "busy");
  if (body.do === "question") return answer(req, undefined, { question: m.ask() });
  const credentialId = str(body.credentialId, 1_400);
  if (body.do === "come in") {
    // a passkey belongs to one address for good, so none is made anywhere else
    if (REAL && new URL(origin).host !== new URL(SITE_URL).host) return no(403, "not from here");
    const publicKey = str(body.publicKey, 400), name = str(body.name, 40), code = str(body.from, 60);
    if (!credentialId || !publicKey || !name || !code) return no(400, "not understood");
    const made = m.comeIn({ code, name, coin: coinOf(body.coin), credentialId, publicKey, origin, answer: signed(body.answer) });
    return answer(req, made, {}, m.letIn(made));
  }
  if (body.do === "sign in" && credentialId) {
    const back = await m.signIn(credentialId, origin, signed(body.answer));
    return answer(req, back, {}, m.letIn(back));
  }
  return no(410, "gone");
}

/** Everything a person can do with their own account. */
async function inside(req: NextRequest, s: Member, body: Body) {
  const a = accounts(), m = members(), id = str(body.id, 60);
  const done = (extra?: object) => answer(req, s, extra);
  switch (body.do) {
    // the page asked before it knew that it was in already
    case "come in": case "sign in": case "question": return done();

    // ---------- paying ----------
    case "text": {
      const words = str(body.text, 300)?.trim();
      if (!words) return no(400, "empty");
      await a.text(s, words, (draftId) => draftId === body.seen, { key: str(body.key, 40) });
      return done();
    }
    case "yes": case "no":
      if (!id) break;
      a.button(s, body.do, id);
      return done();
    case "face ask":
      if (!id) break;
      return done({ face: await a.faceAsk(s, id) });
    case "face send":
      if (!id || !Array.isArray(body.answers)) break;
      a.faceSend(s, id, body.answers.slice(0, 6).map(signed));
      return done();

    // ---------- money in and out ----------
    case "add": return done({ add: await m.add(s) });
    case "take out": {
      const to = str(body.to, 80)?.trim();
      if (!to || !Number.isSafeInteger(body.cents) || (body.cents as number) <= 0) break;
      await m.out(s, body.cents as number, coinOf(body.coin), to);
      return done();
    }
    case "limit":
      if (!Number.isSafeInteger(body.cents)) break;
      return done(await m.setLimit(s, body.cents as number, body.answer ? signed(body.answer) : undefined));

    // ---------- friends ----------
    case "invite": return done({ invite: m.invite(s, str(body.name, 40) ?? "") });
    case "accept": m.accept(s, str(body.from, 60) ?? "", str(body.name, 40) ?? ""); return done();
    case "remove": m.remove(s, id ?? ""); return done();

    // ---------- them ----------
    case "name": m.setName(s, str(body.name, 40) ?? ""); return done();
    case "coin": m.setCoin(s, coinOf(body.coin)); return done();
    case "link": return telegramName() || imessageNumber() ? done({ code: a.linkCode(s) }) : no(404, "in no chat app");
    case "unlink": a.unlink(s); return done();
    case "sign out": {
      m.signOut(s, wordOf(req)!, body.everywhere === true);
      const res = answer(req, undefined);
      // the browser only drops it when told the same way it was given
      res.cookies.set(cookie(req), "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0, secure: secure(req) });
      return res;
    }
  }
  return no(400, "not understood");
}
