/* Which username is whose, and the money that is waiting for one.

   A username is somebody's here once they showed us that it is theirs in that app, and
   it is on one account only. Usernames change hands, though. So we keep what
   the app itself calls the person for good, and where we can ask the app, we ask again
   before anybody pays by one. Money goes to whoever has the username now, or to nobody. */

import type { Held } from "../brain/brain.ts";
import { APPS, appOf, handleOf, inWords, masked, sameHandle, type AppId, type Handle } from "../handles.ts";
import type { Keep } from "../keep.ts";
import type { Look } from "../looks.ts";
import type { Cents } from "../money.ts";
import { handlesOf, lookFor, type Accounts, type Member, type Proved } from "./accounts.ts";
import { No } from "./no.ts";
import { createProofs } from "./proofs.ts";

/** Asks an app what somebody is called there now. Null: they have no username. Undefined: it would not say. */
export type Ask = (uid: string) => Promise<string | null | undefined>;
/** A payment that is waiting for whoever is looking, and who it is from. `by` is only ever a name in the same app. */
export type From = { from: string; look: Look; by?: Handle; cents: Cents; note?: string };

const MOST_HANDLES = 20;
/** Long enough for reading a payment back and saying yes. */
const STILL = 60_000;
type Sure = Handle & { uid?: string };
const STILL_NEWS = 86_400_000;
/** Where the app cannot be asked again, a username counts for this long after it was shown. Then it takes showing it once more. */
export const SHOWN_FOR = 30 * 86_400_000;

export function createUsernames(accounts: Accounts, keep: Keep, nameless: (what: string) => string, more: () => AppId[] = () => []) {
  const proofs = createProofs(keep, nameless), members = accounts.all;
  const asks = new Map<AppId, Ask>(), said = new Map<string, { name: string | null; at: number }>();

  /** Where somebody can show a username today, in the order the page shows them. */
  const apps = (): AppId[] => { const on = new Set([...more(), ...asks.keys()]); return APPS.flatMap(({ id }) => (on.has(id) ? [id] : [])); };

  const on = (s: Member, h: Handle) => handlesOf(s).find((x) => sameHandle(x, h));
  const has = (h: Handle) => members().find((s) => on(s, h));
  /** Whose account a username is on, for somebody who just showed that it is theirs. Not the one who had it before them. */
  function hasStill(p: Proved): Member | undefined {
    const them = has(p), was = them && on(them, p)!;
    // whoever showed it last has it: an old ticket takes it from nobody
    return was?.uid && p.uid && was.uid !== p.uid && (was.at ?? 0) <= (p.at ?? Date.now()) ? undefined : them;
  }
  /** Whoever showed us that this account in an app is theirs, by what the app calls it for good. Whoever showed it last, if it was more than one. */
  const byUid = (app: AppId, uid: string): Member | undefined =>
    members().flatMap((s) => handlesOf(s).filter((h) => h.app === app && h.uid === uid).map((h) => ({ s, at: h.at ?? 0 }))).sort((a, b) => b.at - a.at)[0]?.s;
  function forget(s: Member, h: Handle) {
    s.me.handles = handlesOf(s).filter((x) => !sameHandle(x, h));
    accounts.touch(s);
  }

  /** Somebody goes by another name in an app now, or by none. */
  function nowCalled(app: AppId, uid: string, name?: string | null) {
    const now = name ? handleOf(app, name) : null;
    // whoever had it before them does not have it anymore
    if (now) for (const x of members()) { const was = on(x, now); if (was?.uid && was.uid !== uid) forget(x, now); }
    const s = members().find((x) => handlesOf(x).some((h) => h.app === app && h.uid === uid));
    if (!s) return;
    said.set(`${app} ${uid}`, { name: now?.name ?? null, at: Date.now() });
    const same = now && on(s, now);
    // the app itself just said that they still have it, which is as good as showing it again
    if (same) { if (Date.now() - (same.at ?? 0) > STILL_NEWS) { same.at = Date.now(); accounts.touch(s); } return; }
    const free = now && !has(now);
    s.me.handles = handlesOf(s).flatMap((h) => (h.app === app && h.uid === uid ? (free ? [{ ...h, ...now, at: Date.now() }] : []) : [h]));
    accounts.touch(s);
    if (free) collect(s, [{ ...now, uid }]);
  }

  /** Who here has this username now. The app is asked, where it can be, and what it says counts. */
  async function whose(h: Handle): Promise<Member | undefined> {
    const them = has(h), was = them && on(them, h)!, uid = was?.uid;
    if (!them || !was) return;
    if (h.app !== "telegram") {
      if (Date.now() - (was.at ?? 0) <= SHOWN_FOR) return them;
      // it may be somebody else's by now, so the money waits until one of them shows it
      forget(them, h);
      return void accounts.say(them, `It's been a month since you showed me ${inWords(h)}. Sign in with it again, and people can pay you by it.`);
    }
    if (!uid) return them;
    const known = said.get(`${h.app} ${uid}`);
    if (!known || Date.now() - known.at > STILL) {
      const name = await asks.get(h.app)?.(uid).catch(() => undefined);
      if (name === undefined) throw new No(`I can't ask ${appOf(h.app)!.label} who that is right now. Try again in a minute.`);
      nowCalled(h.app, uid, name);
    } else if (known.name !== h.name) nowCalled(h.app, uid, known.name);
    return has(h);
  }

  // ---------- showing that one is yours ----------

  /** Puts a username on their account, and everything that is waiting for it. Answers with why not.
      `here`: they signed in over there from this very browser. A link does not count as that, because somebody else can have made it to put an X of theirs on this account. */
  function take(s: Member, p: Proved, here = false): string | undefined {
    const them = hasStill(p);
    if (them && them !== s) return `${inWords(p)} is on another account already.`;
    const rest = handlesOf(s).filter((h) => h.app !== p.app || (h.name !== p.name && (!p.uid || h.uid !== p.uid)));
    if (rest.length >= MOST_HANDLES) return "That's as many usernames as I can keep.";
    const before = has(p);
    if (before && before !== s) forget(before, p);
    // shown again by a link, it is still the one they signed in to themselves
    const sure = here || (!!p.uid && handlesOf(s).some((h) => h.here && h.app === p.app && h.uid === p.uid));
    s.me.handles = [...rest, { ...p, at: p.at ?? Date.now(), ...(sure ? { here: true as const } : {}) }];
    // they can pay with a post right away, from the first X they connect
    if (here && p.app === "x" && p.uid && !s.me.posts && !s.me.noPosts) { s.me.posts = p.uid; s.me.newPosts = true; }
    accounts.touch(s);
    // a ticket is good for a while, and the name may be somebody else's by now. Where the app can be asked, it is, before any money goes
    if (asks.has(p.app)) void pickUp(s); else collect(s, [p]);
  }
  /** They do not want to be paid by this one anymore. Whoever shows that it is theirs can have it. */
  function leave(s: Member, h: Handle) {
    const was = on(s, h);
    if (!was) return;
    if (was.uid && s.me.posts === was.uid) delete s.me.posts;
    forget(s, h);
  }
  /** Whose username a link says this is, when that is news. Links get passed on, so whoever is signed in is asked first. */
  const offered = (s: Member, word?: string): Handle | undefined => { const p = proofs.look(word); return p && !on(s, p) ? bare(p) : undefined; };
  /** A ticket, in a browser that is signed in. It counts once, whatever comes of it. */
  function redeem(s: Member, word?: string, here = false) {
    const p = proofs.look(word);
    if (!p) return;
    proofs.drop(word!);
    const had = !!on(s, p), no = take(s, p, here);
    if (no) accounts.say(s, no);
    else if (!had) accounts.say(s, `${inWords(p)} is yours here now. Anyone can pay you by it.`);
  }

  // ---------- money that waits for one ----------

  function* aside(): Generator<[Member, Held]> { for (const s of members()) for (const h of s.account.held) yield [s, h]; }
  /** The same username, and the same account behind it where we know both. */
  const isFor = (x: Held, h: Sure) => sameHandle(x.to, h) && (!x.uid || !h.uid || x.uid === h.uid);
  const waitsFor = (h: Sure) => [...aside()].filter(([, x]) => !x.claimed && x.until > Date.now() && isFor(x, h));
  /** Theirs now: what waits for these usernames, which we just made sure of, and whatever they claimed before and did not get. */
  function collect(s: Member, sure: Sure[]) {
    for (const [by, h] of [...aside()]) {
      if (h.claimed ? h.claimed.chat !== s.id : !sure.some((x) => isFor(h, x))) continue;
      // they sent it to themselves
      if (by === s) accounts.giveBack(s, h.id);
      else accounts.handOver(by, h.id, s);
    }
  }
  /** The same, for somebody who has been here a while. */
  async function pickUp(s: Member) {
    const sure: Sure[] = [];
    for (const h of handlesOf(s)) if (waitsFor(h).length && (await whose(h).catch(() => undefined)) === s) sure.push(h);
    collect(s, sure);
  }
  // it can be on somebody's account by the time the sender says yes
  accounts.whenHeld((_, h) => { const them = has(h.to); if (them) void pickUp(them); });

  /** What somebody may hear about who sent them something. */
  const fromWhom = (by: Member, h: Pick<Held, "to" | "cents" | "note">): From => {
    // the same app only: which other names somebody has is theirs to tell. An address or a number never
    const mine = appOf(h.to.app)!.asks === "username" ? handlesOf(by).find((x) => x.app === h.to.app) : undefined;
    return { from: by.me.name, look: lookFor(by.me), ...(mine ? { by: bare(mine) } : {}), cents: h.cents, ...(h.note ? { note: h.note } : {}) };
  };
  const waiting = (h: Sure) => waitsFor(h).map(([by, x]) => fromWhom(by, x));
  /** What a link leads to. It says who sent how much, and opens nothing. Links get passed on, so
      somebody's address is only whole for whoever showed that it is theirs. */
  function claim(code: string | undefined, sure: Handle[]): (From & { to: Handle; state: "waiting" | "gone" }) | undefined {
    if (!code) return;
    const seen = (h: Handle) => (sure.some((x) => sameHandle(x, h)) ? h : masked(h));
    for (const [by, h] of aside()) if (h.code === code) return { ...fromWhom(by, h), to: seen(h.to), state: h.claimed || h.until <= Date.now() ? "gone" : "waiting" };
    for (const by of members()) for (const l of by.lines) if (l.kind === "money" && l.code === code) return { ...fromWhom(by, { ...l, to: l.to! }), to: seen(l.to!), state: "gone" };
  }

  return {
    apps, whose, byUid, hasStill, nowCalled, take, leave, redeem, offered, pickUp, collect, waiting, claim,
    /** The newest link to something that waits for this username. */
    codeFor: (h: Handle) => waitsFor(h).at(-1)?.[1].code,
    ticket: proofs.make, look: proofs.look, drop: proofs.drop,
    /** An app that can say what somebody is called now. From here on people can show their usernames there. */
    asks: (app: AppId, ask: Ask) => void asks.set(app, ask),
  };
}
export type Usernames = ReturnType<typeof createUsernames>;
export const bare = ({ app, name }: Handle): Handle => ({ app, name });
