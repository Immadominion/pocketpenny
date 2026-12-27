/* The one door the app talks to. Nobody has a chat before they have an account, and
   the cookie holds a word that lets this browser in.

   After a login a browser may look and be paid. A yes takes their PIN there, from a moment ago.
   For anything else their passkey is shown first, once. What would let something new in
   takes it again. Which is which is in lib/accounts/gate.ts. */

import { NextResponse, type NextRequest } from "next/server";
import { isBusy, WAYS, type Member } from "@/lib/accounts/accounts";
import { asker, fromHere, heldBy, hold, newHere, tooMany } from "@/lib/accounts/browser";
import { gate } from "@/lib/accounts/gate";
import { accounts, beginBy, members, voices } from "@/lib/accounts/live";
import { isNo, type Guest } from "@/lib/accounts/members";
import { No } from "@/lib/accounts/no";
import { mail } from "@/lib/apps/live";
import { keysOf } from "@/lib/apps/signin";
import { smallBody } from "@/lib/body";
import { appOf, handleOf, type Handle } from "@/lib/handles";
import { imessageNumber } from "@/lib/imessage/live";
import { EUROS, REAL } from "@/lib/mode";
import type { FaceAnswer } from "@/lib/pay/send";
import { push } from "@/lib/push/live";
import { isPin } from "@/lib/pin";
import { SITE_URL } from "@/lib/site";
import { telegramName } from "@/lib/telegram/live";
import { disconnectPenny, pennyOnX, xName } from "@/lib/x/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 12_000;
const HEADERS = { "Cache-Control": "no-store" };
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });
const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined);
/** Words of ours that a page passes on from behind the # of a link. */
const word = (req: NextRequest, header: string, max: number) => { const v = str(req.headers.get(header), max); return v && /^[\w-]+$/.test(v) ? v : undefined; };
/** In a header, because hosts write addresses down, and some of these open something. */
const invitationIn = (req: NextRequest) => str(req.headers.get("x-invitation"), 60), claimIn = (req: NextRequest) => word(req, "x-claim", 40), askIn = (req: NextRequest) => word(req, "x-ask", 40);
/** That a username is theirs, from our bot's own link. */
const linkTicket = (req: NextRequest) => word(req, "x-ticket", 80);
/** For whoever is signed in, once their passkey was shown here. This browser came back from the app itself, so that counts at once.
    A link can come from anybody, so it only counts by itself for a username that is on this account already. */
function redeemed(req: NextRequest, s: Member, unlocked = members().unlocked(s, heldBy(req))) {
  if (!unlocked) return;
  const { names } = members(), link = linkTicket(req);
  names.redeem(s, heldBy(req, "in"));
  if (names.links.look(link) && !names.offered(s, link)) names.redeemLink(s, link);
}

/** `key` lets this browser in from now on. */
function answer(req: NextRequest, s: Member | undefined, extra: object = {}, { key = heldBy(req), ticket = heldBy(req, "in") }: { key?: string; ticket?: string } = {}) {
  const m = members(), code = invitationIn(req), claim = claimIn(req), ask = askIn(req), telegram = telegramName();
  /** the two ways an address can be shown to be somebody's */
  const email = { google: !!keysOf("email"), code: !!mail() };
  const unlocked = !!s && m.unlocked(s, key);
  let body: object;
  if (s) {
    const from = code ? m.from(code) : undefined, invitation = code ? { invitation: from ? { from: from.from } : { spent: true } } : {};
    const offered = m.names.offered(s, linkTicket(req));
    body = { ...m.view(s, claim, ask), unlocked, telegram, imessage: imessageNumber(), x: xName(), ...(s.me.first ? { penny: pennyOnX() } : {}), email, ...(offered ? { offered } : {}), ...invitation, ...extra };
  } else body = { guest: { ...m.guest({ code, ticket, link: linkTicket(req), claim, ask }), telegram, email }, ...extra } satisfies Guest;
  const res = NextResponse.json(body, { headers: HEADERS });
  if (s && key) hold(req, res, "", key);
  // it counted, or it never will
  if (heldBy(req, "in") && (unlocked || !m.names.look(heldBy(req, "in")))) hold(req, res, "in", null);
  return res;
}

export function GET(req: NextRequest) {
  const s = members().byKey(heldBy(req));
  if (s) {
    accounts().warmUp();
    // a username they just showed us goes on their account
    redeemed(req, s);
    // behind the reply: what came in is told the next time the page asks
    void members().fetch(s, req.nextUrl.searchParams.has("watch") ? 4_000 : 10_000).catch((e) => console.warn(`pocketpenny: looking for money: ${(e as Error).message}`));
  }
  return answer(req, s);
}

const signed = (a: unknown): FaceAnswer => {
  const o = (a ?? {}) as Record<string, unknown>;
  return { authenticatorData: str(o.authenticatorData, 2_000) ?? "", clientDataJSON: str(o.clientDataJSON, 2_000) ?? "", signature: str(o.signature, 200) ?? "" };
};
const coinOf = (v: unknown) => (v === "EUR" ? "EUR" : "USD") as "USD" | "EUR";
/** What somebody wants to be paid in. */
const wants = (v: unknown) => (EUROS ? coinOf(v) : "USD");
type Body = Record<string, unknown>;

export async function POST(req: NextRequest) {
  if (!fromHere(req)) return no(403, "not from here");
  const raw = await smallBody(req, MAX_BODY);
  if (raw == null) return no(413, "too long");
  let body: Body;
  try { body = JSON.parse(raw); } catch { return no(400, "not understood"); }
  if (!body || typeof body !== "object") return no(400, "not understood");

  const s = members().byKey(heldBy(req));
  try { return s ? await inside(req, s, body) : await atTheDoor(req, body); }
  catch (e) {
    // these are for their eyes, in our words
    if (isNo(e)) return no(422, e.message);
    if (isBusy(e)) return no(429, "busy");
    console.error("pocketpenny:", e);
    return no(503, "failed");
  }
}

/** What somebody may ask before we know who they are. */
async function atTheDoor(req: NextRequest, body: Body) {
  const m = members(), origin = req.headers.get("origin")!;
  if (tooMany(req)) return no(429, "busy");
  const credentialId = str(body.credentialId, 1_400), publicKey = str(body.publicKey, 400);
  // a new passkey signs something else than one that has an account
  if (body.do === "question") return answer(req, undefined, credentialId && publicKey ? m.begin(credentialId, publicKey, await beginBy()) : { question: m.ask() });
  if (body.do === "come in") {
    // a passkey belongs to one address for good, so none is made anywhere else
    if (REAL && new URL(origin).host !== new URL(SITE_URL).host) return no(403, "not from here");
    const name = str(body.name, 40), code = str(body.from, 60), slip = str(body.slip, 200);
    if (!credentialId || !publicKey || !name || !slip) return no(400, "not understood");
    const here = newHere(req);
    if (here.full) throw new No("A lot of people came in from where you are today. Try again tomorrow.");
    const made = m.comeIn({ code, ticket: heldBy(req, "in"), link: linkTicket(req), ask: askIn(req), name, look: body.look, coin: wants(body.coin), credentialId, publicKey, slip, origin, answer: signed(body.answer) });
    here.count();
    const res = answer(req, made, {}, { key: m.letIn(made, credentialId) });
    // it did its work
    hold(req, res, "in", null);
    return res;
  }
  if (body.do === "sign in" && credentialId) {
    const back = await m.signIn(credentialId, origin, signed(body.answer));
    // they came with a username that is on this account, and maybe with money waiting for it
    redeemed(req, back, true);
    return answer(req, back, {}, { key: m.letIn(back, credentialId) });
  }
  if (body.do === "prove") return prove(req, body);
  if (body.do === "code") {
    const address = codeFrom(req, body), known = m.names.logIn(address), ticket = known ? undefined : m.names.ticket(address);
    const res = known ? answer(req, known, {}, { key: m.letIn(known) }) : answer(req, undefined, {}, { ticket });
    hold(req, res, "in", ticket ?? null);
    hold(req, res, "code", null);
    return res;
  }
  return no(410, "gone");
}

/** Where somebody goes to show that a username is theirs. For mail, six numbers come to them. */
async function prove(req: NextRequest, body: Body, s?: Member) {
  const app = appOf(str(body.app, 20) ?? "")?.id, said = str(body.name, 254);
  if (!app || !members().names.apps().includes(app)) throw new No("That one isn't here yet. Pick another.");
  if (app === "telegram" && !keysOf(app)) return answer(req, s, { go: `https://t.me/${telegramName()}?start=${claimIn(req) ? `c_${claimIn(req)}` : "in"}` });
  const post = app === "email" && said ? mail() : undefined;
  if (!post) {
    if (!keysOf(app)) throw new No("Type your address first.");
    return answer(req, s, { go: `${SITE_URL}/api/in/${app}${body.at === "you" || body.at === "app" ? `?${body.at}` : ""}` });
  }
  const to = handleOf("email", said!);
  if (!to) throw new No("That address doesn't look right.");
  const waits = await post.ask(to, s?.id ?? asker(req)), res = answer(req, s, { sent: true });
  hold(req, res, "code", waits);
  return res;
}
function codeFrom(req: NextRequest, body: Body): Handle {
  const post = mail();
  if (!post) throw new No("That code is too old. Ask for a new one.");
  return post.answer(heldBy(req, "code"), str(body.code, 20) ?? "");
}
const toWhom = (v: unknown): Handle | { person: string } | null => {
  const o = (v ?? {}) as Record<string, unknown>, person = str(o.person, 60);
  return person ? { person } : handleOf(str(o.app, 20) ?? "", str(o.name, 300) ?? "");
};
const centsOf = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= 100_000_000 ? (v as number) : undefined);

/** Everything a person can do with their own account. */
async function inside(req: NextRequest, s: Member, body: Body) {
  const a = accounts(), m = members(), id = str(body.id, 60), goal = str(body.goal, 20) || undefined, key = heldBy(req)!, what = str(body.do, 40) ?? "";
  const { takes, forPin, goes } = gate(a, m, s, key, body);
  const first = (error: "key" | "pin", more: object) => NextResponse.json({ error, ...more }, { status: 428, headers: HEADERS });
  if (takes === "key") return first("key", { question: m.ask(), keys: m.keysOf(s).map((k) => k.credentialId), ...(forPin ? { pin: m.pinOf(s) ?? "none" } : {}) });
  if (takes) return first("pin", { pin: takes });
  // but never what stops somebody. A PIN has a count of its own
  if (what !== "unlock" && what !== "not lost" && what !== "pin" && !m.trusted(s, key) && m.looks(s.id)) return no(429, "busy");
  redeemed(req, s);
  const done = (extra?: object) => answer(req, s, extra);
  switch (what) {
    // the page asked before it knew that it was in already
    case "come in": case "sign in": case "question": return done();

    // ---------- their passkey ----------
    case "unlock": {
      m.unlock(s, key, str(body.credentialId, 1_400) ?? "", req.headers.get("origin")!, signed(body.answer));
      redeemed(req, s);
      return done();
    }
    case "pin": {
      if (!isPin(body.pin)) break;
      const left = await m.tryPin(s, key, body.pin);
      return done(left == null ? undefined : { left });
    }
    // their key was shown just now. Without a PIN in it, the page only wants to know that
    case "new pin":
      if (body.pin == null) return first("pin", { pin: "pick" });
      await m.setPin(s, key, str(body.pin, 20) ?? "");
      return done();
    // nothing but showing it, for what does not come by this door
    case "open": return done();
    case "add key": {
      const credentialId = str(body.credentialId, 1_400), publicKey = str(body.publicKey, 400);
      if (!credentialId || !publicKey) break;
      return done(await m.addKey(s, credentialId, publicKey, body.answer ? signed(body.answer) : undefined, m.keyIn(s, key)));
    }
    case "lost": m.lose(s); return done();
    case "not lost": m.found(s); return done();

    // ---------- paying ----------
    case "text": {
      const words = str(body.text, 300)?.trim();
      if (!words) return no(400, "empty");
      // a payment that got ready only just now was not on their screen, and nobody typed a PIN for it
      await a.text(s, words, (draftId) => goes && draftId === body.seen, { key: str(body.key, 40) });
      return done();
    }
    case "pay": {
      const to = toWhom(body.to), cents = centsOf(body.cents);
      if (!cents) break;
      if (!to) throw new No("That name doesn't look right.");
      await m.pay(s, to, cents, str(body.note, 200), { ask: str(body.ask, 40), ...(body.every === "week" || body.every === "month" ? { every: body.every } : {}) });
      return done();
    }
    case "stop repeating": m.repeats.stop(s, id ?? ""); return done();

    // ---------- asking ----------
    case "ask": {
      const note = str(body.note, 200), cents = centsOf(body.cents);
      if (Array.isArray(body.of)) {
        const of = body.of.slice(0, 11).map((o) => ({ person: str((o as Body)?.person, 60) ?? "", cents: centsOf((o as Body)?.cents) ?? 0 }));
        if (of.some((o) => !o.cents)) break;
        m.asks.askThem(s, of, note);
        return done();
      }
      if (!cents) break;
      return done({ made: m.asks.askAnyone(s, cents, note) });
    }
    case "ask off": m.asks.off(s, id ?? ""); return done();
    case "my link": return done({ made: m.asks.own(s) });
    // whoever made the link they opened becomes somebody they can pay
    case "meet": m.meetAsker(s, askIn(req)); return done();
    case "call back": m.callBack(s, id ?? ""); return done();
    case "yes": case "no":
      if (!id) break;
      a.button(s, what, id);
      return done();
    case "face ask":
      if (!id) break;
      return done({ face: await a.faceAsk(s, id, m.keyIn(s, key)) });
    case "face send":
      if (!id || !Array.isArray(body.answers)) break;
      a.faceSend(s, id, body.answers.slice(0, 6).map(signed));
      return done();

    // ---------- money in and out ----------
    case "add": return done({ add: await m.add(s) });
    case "swap": {
      const seen = centsOf(body.cents);
      if (!seen) break;
      await m.swap(s, seen);
      return done();
    }
    case "want": {
      const way = WAYS.find((w) => w === body.way);
      if (!way) break;
      m.want(s, way, body.on === true);
      return done();
    }
    case "take out": {
      const to = str(body.to, 80)?.trim(), cents = centsOf(body.cents);
      if (!to || !cents) break;
      await m.out(s, cents, coinOf(body.coin), to);
      return done();
    }
    case "limit":
      if (!Number.isSafeInteger(body.cents)) break;
      return done(await m.setLimit(s, body.cents as number, body.answer ? signed(body.answer) : undefined, m.keyIn(s, key)));

    // ---------- savings ----------
    case "save": {
      const cents = centsOf(body.cents);
      if (!cents) break;
      m.savings.save(s, cents, goal);
      return done();
    }
    // these two say what the passkey has to sign, and take the answer
    case "earn": return done(await m.savings.earn(s, body.answer ? signed(body.answer) : undefined, m.keyIn(s, key)));
    case "unsave": {
      const cents = centsOf(body.cents);
      if (!cents) break;
      return done(await m.savings.take(s, cents, goal, body.answer ? signed(body.answer) : undefined, m.keyIn(s, key)));
    }
    case "goal": m.savings.setGoal(s, id, { name: str(body.name, 60) ?? "", thing: body.thing, target: centsOf(body.target) ?? 0 }); return done();
    case "no goal": m.savings.dropGoal(s, id ?? ""); return done();
    case "round up": m.savings.roundUp(s, body.on === true, goal); return done();
    case "save every": m.savings.regular(s, centsOf(body.cents) ?? 0, body.every === "month" ? "month" : "week", goal); return done();
    case "save share": m.savings.share(s, Number(body.percent), goal); return done();

    case "posts": m.posts(s, body.on === true); return done();
    case "posts up to":
      if (!Number.isSafeInteger(body.cents)) break;
      m.postsMost(s, body.cents as number);
      return done();
    case "usual":
      if (!Number.isSafeInteger(body.cents)) break;
      m.setUsual(s, body.cents as number);
      return done();
    case "saw why": m.sawWhy(s); return done();
    case "saw posts": m.sawPosts(s); return done();
    // only whoever opened Pocketpenny gave Penny her account on X
    case "penny on": return s.me.first ? done({ go: `${SITE_URL}/api/in/x?penny` }) : no(400, "not understood");
    case "penny off": if (s.me.first) { a.hear(s); disconnectPenny(); } return done();

    case "practice money": m.practice(s); return done();
    // what a payment was for. The sound comes on its own, at /api/voice
    case "say": {
      if (!Number.isSafeInteger(body.line)) break;
      a.hear(s);
      voices().say(s, body.line as number, { words: body.words, tag: body.tag, seconds: body.seconds, wave: body.wave });
      return done();
    }

    // ---------- friends ----------
    case "invite": return done({ invite: m.invite(s, str(body.name, 40) ?? "") });
    case "accept": m.accept(s, str(body.from, 60) ?? "", str(body.name, 40) ?? ""); return done();
    case "call": m.call(s, id ?? "", str(body.name, 40) ?? ""); return done();
    case "remove": m.remove(s, id ?? ""); return done();

    // ---------- them ----------
    case "name": m.setName(s, str(body.name, 40) ?? ""); return done();
    case "look": m.setLook(s, body.look); return done();
    case "prove": a.hear(s); return prove(req, body, s);
    case "code": {
      a.hear(s);
      const why = m.names.take(s, codeFrom(req, body), true);
      if (why) throw new No(why);
      const res = done();
      hold(req, res, "code", null);
      return res;
    }
    // the username their link says is theirs, once they say so too
    case "take on": m.names.redeemLink(s, linkTicket(req)); return done();
    case "take off": {
      const h = handleOf(str(body.app, 20) ?? "", str(body.name, 300) ?? "");
      a.hear(s);
      if (h) m.names.leave(s, h);
      return done();
    }
    case "coin": m.setCoin(s, wants(body.coin)); return done();
    case "link": return telegramName() || imessageNumber() ? done({ code: a.linkCode(s) }) : no(404, "in no chat app");
    case "unlink": a.unlink(s); return done();
    case "sign out": {
      const anew = m.signOut(s, key, body.everywhere === true);
      // this browser stays, and so does what it hears: whoever they are throwing out may try to come back
      if (body.everywhere === true) { push().dropAll(s.id, str(body.endpoint, 1_000)); return answer(req, s, {}, { key: anew }); }
      const res = answer(req, undefined);
      hold(req, res, "", null);
      return res;
    }
  }
  return no(400, "not understood");
}
