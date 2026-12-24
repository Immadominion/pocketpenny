/* The same door as route.ts, where people are real. Nobody has a chat before they
   have an account, and the cookie holds a word that lets this browser in. */

import { NextResponse, type NextRequest } from "next/server";
import { whoIsAsking } from "@/lib/demo/address";
import { isBusy, type Session } from "@/lib/demo/demo";
import { demo, members } from "@/lib/demo/live";
import { isNo, KEY_DAYS, type Guest } from "@/lib/demo/members";
import type { FaceAnswer } from "@/lib/pay/send";
import { imessageNumber } from "@/lib/imessage/live";
import { REAL } from "@/lib/mode";
import { SITE_URL } from "@/lib/site";
import { telegramName } from "@/lib/telegram/live";

// a name of its own, so a cookie from the test site on the same address is never taken for a key
const COOKIE = "penny-key";
const HEADERS = { "Cache-Control": "no-store" };
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined);
const secure = (req: NextRequest) => (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol).startsWith("https");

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

function answer(req: NextRequest, s: Session | undefined, extra: object = {}, word = req.cookies.get(COOKIE)?.value) {
  // in a header, because hosts write addresses down, and this opens an account
  const code = str(req.headers.get("x-penny-invitation"), 60), from = code ? members().from(code, !s) : undefined;
  const invitation = code ? { invitation: from ? { from: from.from } : { spent: true } } : {};
  const imessage = req.nextUrl.searchParams.has("imessage") ? imessageNumber() : undefined;
  const body = s
    ? { ...members().view(s), telegram: telegramName(), imessage, ...invitation, ...extra }
    : { guest: { invited: !!from, from: from?.from, spent: !!code && !from, closed: !members().room() }, ...extra } satisfies Guest;
  const res = NextResponse.json(body, { headers: HEADERS });
  if (s && word) res.cookies.set(COOKIE, word, { httpOnly: true, sameSite: "lax", path: "/", maxAge: KEY_DAYS * 86_400, secure: secure(req) });
  return res;
}

export function memberGet(req: NextRequest) {
  const s = members().byKey(req.cookies.get(COOKIE)?.value);
  // behind the reply: what came in is told the next time the page asks
  if (s) void members().fetch(s, req.nextUrl.searchParams.has("watch") ? 4_000 : 10_000).catch((e) => console.warn(`penny: looking for money: ${(e as Error).message}`));
  if (s) demo().warmUp();
  return answer(req, s);
}

const signed = (a: unknown): FaceAnswer => {
  const o = (a ?? {}) as Record<string, unknown>;
  return { authenticatorData: str(o.authenticatorData, 2_000) ?? "", clientDataJSON: str(o.clientDataJSON, 2_000) ?? "", signature: str(o.signature, 200) ?? "" };
};
const coinOf = (v: unknown) => (v === "EUR" ? "EUR" : "USD") as "USD" | "EUR";

/** Everything only a member's page asks for. Undefined when it is something the two kinds of site share. */
export async function memberPost(req: NextRequest, body: Record<string, unknown>): Promise<{ s?: Session; res?: NextResponse }> {
  const m = members(), word = req.cookies.get(COOKIE)?.value, s = m.byKey(word), origin = req.headers.get("origin")!;
  const done = (extra?: object) => ({ s, res: answer(req, s, extra) });
  try {
    if (!s) {
      if (tooMany(req)) return { res: no(429, "busy") };
      if (body.do === "question") return { res: answer(req, undefined, { question: m.ask() }) };
      const credentialId = str(body.credentialId, 1_400);
      if (body.do === "come in") {
        // a passkey belongs to one address for good, so none is made anywhere else
        if (REAL && new URL(origin).host !== new URL(SITE_URL).host) return { res: no(403, "not from here") };
        const publicKey = str(body.publicKey, 400), name = str(body.name, 40), code = str(body.from, 60);
        if (!credentialId || !publicKey || !name || !code) return { res: no(400, "not understood") };
        const made = m.comeIn({ code, name, coin: coinOf(body.coin), credentialId, publicKey, origin, answer: signed(body.answer) });
        return { res: answer(req, made, {}, m.letIn(made)) };
      }
      if (body.do === "sign in" && credentialId) {
        const back = await m.signIn(credentialId, origin, signed(body.answer));
        return { res: answer(req, back, {}, m.letIn(back)) };
      }
      return { res: no(410, "gone") };
    }
    if (body.do === "come in" || body.do === "sign in" || body.do === "question") return done();
    if (body.do === "sign out") {
      m.signOut(s, word!, body.everywhere === true);
      const res = answer(req, undefined);
      res.cookies.delete(COOKIE);
      return { s, res };
    }
    if (body.do === "invite") return done({ invite: m.invite(s, str(body.name, 40) ?? "") });
    if (body.do === "accept") { m.accept(s, str(body.from, 60) ?? "", str(body.name, 40) ?? ""); return done(); }
    if (body.do === "remove") { m.remove(s, str(body.id, 60) ?? ""); return done(); }
    if (body.do === "name") { m.setName(s, str(body.name, 40) ?? ""); return done(); }
    if (body.do === "coin") { m.setCoin(s, coinOf(body.coin)); return done(); }
    if (body.do === "limit" && Number.isSafeInteger(body.cents)) return done(m.setLimit(s, body.cents as number, origin, body.answer ? signed(body.answer) : undefined));
    if (body.do === "add") return done({ add: await m.add(s) });
    if (body.do === "take out") {
      const to = str(body.to, 80)?.trim();
      if (!to || !Number.isSafeInteger(body.cents) || (body.cents as number) <= 0) return { res: no(400, "not understood") };
      await m.out(s, body.cents as number, coinOf(body.coin), to);
      return done();
    }
    // a passkey is made once, on the way in, and a visitor's side is only on the test site
    if (body.do === "face learn" || body.do === "start over") return { res: no(400, "not understood") };
    return { s };
  } catch (e) {
    // these are for their eyes, in Penny's words
    if (isNo(e)) return { res: no(422, e.message) };
    if (isBusy(e)) return { res: no(429, "busy") };
    console.error("penny:", e);
    return { res: no(503, "failed") };
  }
}
export const memberAnswer = answer;
