/* Logging in, and showing that a username is yours, on the app's own sign-in page. We ask for the least
   each app has, look once at what they are called there, and throw the key away. It is
   never kept, and never in a log.

   Endpoints and fields are from each app's own documentation, December 2026. */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Proved } from "../accounts/accounts.ts";
import { handleOf, type AppId } from "../handles.ts";

type Keys = { id: string; secret: string };
type Json = Record<string, any>;
type Door = {
  /** what its two settings begin with */
  env: string;
  /** where they sign in, what we ask to see, and where a code becomes a key */
  at: string; scope: string; token: string;
  /** the code is good for nothing without a word only we have */
  pkce?: true;
  /** its keys go in a header and not with the rest. "both": the public one goes there too */
  basic?: true | "both";
  more?: Record<string, string>;
  /** Where it says who they are. Without it that came along with the key, from this sender. */
  who?: string;
  sender?: string;
  bearer?: string;
  /** their username, and what the app calls them for good */
  read(said: Json, keys: Keys): { name?: unknown; uid?: unknown } | undefined;
};

export const DOORS: Partial<Record<AppId, Door>> = {
  x: {
    env: "X", at: "https://x.com/i/oauth2/authorize", scope: "users.read tweet.read", token: "https://api.x.com/2/oauth2/token", pkce: true, basic: true,
    who: "https://api.x.com/2/users/me", read: ({ data }) => ({ name: data?.username, uid: data?.id }),
  },
  discord: {
    env: "DISCORD", at: "https://discord.com/oauth2/authorize", scope: "identify", token: "https://discord.com/api/oauth2/token", pkce: true,
    // an old kind of name with a number after it can be on many people
    who: "https://discord.com/api/v10/users/@me", read: (u) => (!u.discriminator || u.discriminator === "0" ? { name: u.username, uid: u.id } : undefined),
  },
  github: {
    env: "GITHUB", at: "https://github.com/login/oauth/authorize", scope: "", token: "https://github.com/login/oauth/access_token", pkce: true,
    who: "https://api.github.com/user", read: (u) => ({ name: u.login, uid: u.id }),
  },
  twitch: {
    // "openid" shows nothing but who they are
    env: "TWITCH", at: "https://id.twitch.tv/oauth2/authorize", scope: "openid", token: "https://id.twitch.tv/oauth2/token",
    who: "https://id.twitch.tv/oauth2/validate", bearer: "OAuth", read: (u, { id }) => (u.client_id === id ? { name: u.login, uid: u.user_id } : undefined),
  },
  reddit: {
    env: "REDDIT", at: "https://www.reddit.com/api/v1/authorize", scope: "identity", token: "https://www.reddit.com/api/v1/access_token", basic: true, more: { duration: "temporary" },
    who: "https://oauth.reddit.com/api/v1/me", read: (u) => ({ name: u.name, uid: u.id }),
  },
  // Telegram's own sign-in page. Our bot can show whose username it is too, but by a link, and links get passed on
  telegram: {
    env: "TELEGRAM", at: "https://oauth.telegram.org/auth", scope: "openid profile", token: "https://oauth.telegram.org/token", pkce: true, basic: "both",
    sender: "https://oauth.telegram.org", read: (u) => ({ name: u.preferred_username, uid: u.id }),
  },
  email: {
    env: "GOOGLE", at: "https://accounts.google.com/o/oauth2/v2/auth", scope: "openid email", token: "https://oauth2.googleapis.com/token", pkce: true, more: { prompt: "select_account" },
    // Google only speaks for its own mail, and for a company's whose mail it runs. Anybody can open an account there with somebody else's old address
    who: "https://openidconnect.googleapis.com/v1/userinfo",
    read: (u) => ((u.email_verified === true || u.email_verified === "true") && (/@gmail\.com$/i.test(`${u.email}`) || u.hd) ? { name: u.email, uid: u.sub } : undefined),
  },
};

export function keysOf(app: string, env: Record<string, string | undefined> = process.env): Keys | undefined {
  const d = Object.hasOwn(DOORS, app) ? DOORS[app as AppId] : undefined, id = d && env[`${d.env}_CLIENT_ID`]?.trim(), secret = d && env[`${d.env}_CLIENT_SECRET`]?.trim();
  return id && secret ? { id, secret } : undefined;
}
/** The one address an app sends people back to. It has to be written down at the app exactly like this. */
export const backAt = (site: string, app: string) => `${site.replace(/\/$/, "")}/api/in/${app}/back`;

/** Where to send them, and what their browser holds on to until they are back. `scope` is for the one time that we ask for more than who they are. */
export function begin(app: AppId, site: string, keys: Keys, scope = DOORS[app]!.scope): { url: string; hold: string } {
  const d = DOORS[app]!, state = randomBytes(24).toString("base64url"), word = randomBytes(32).toString("base64url"), url = new URL(d.at);
  const ask: Record<string, string> = {
    response_type: "code", client_id: keys.id, redirect_uri: backAt(site, app), state, ...(scope ? { scope } : {}), ...d.more,
    ...(d.pkce ? { code_challenge: createHash("sha256").update(word).digest("base64url"), code_challenge_method: "S256" } : {}),
  };
  for (const [k, v] of Object.entries(ask)) url.searchParams.set(k, v);
  return { url: url.href.replaceAll("+", "%20"), hold: `${app}.${state}.${word}` };
}

const same = (a: string, b: string) => { const [x, y] = [a, b].map((s) => createHash("sha256").update(s).digest()); return timingSafeEqual(x, y); };

type Back = { code?: string | null; state?: string | null };
/** They are back. Only in the browser that left, and only once. Null when that is not so, or when the app would not say who they are. */
export async function finish(app: AppId, site: string, keys: Keys, back: Back, hold: string | undefined, go: typeof fetch = fetch): Promise<Proved | null> {
  const said = await signedIn(app, site, keys, back, hold, go), { name, uid } = (said && DOORS[app]!.read(said.who, keys)) ?? {};
  const handle = typeof name === "string" ? handleOf(app, name) : null;
  // only a name that is theirs letter by letter, not one we had to tidy into something else
  if (!handle || handle.name !== (name as string).toLowerCase()) return null;
  return { ...handle, ...(typeof uid === "string" || typeof uid === "number" ? { uid: `${uid}` } : {}) };
}
/** All the app gave for the code, and in `who` what it says about them. It holds a key, so nobody keeps it but Penny, whose own account it is. */
export async function signedIn(app: AppId, site: string, keys: Keys, back: Back, hold: string | undefined, go: typeof fetch = fetch): Promise<(Json & { who: Json }) | null> {
  const d = DOORS[app]!, [left, state, word] = hold?.split(".") ?? [];
  if (!back.code || !back.state || !state || !word || left !== app || !same(back.state, state)) return null;
  const about = { Accept: "application/json", "User-Agent": "Pocketpenny" };
  const json = async (what: string, url: string, init: RequestInit): Promise<Json> => {
    // no error here says more than the number, because the rest may hold a key
    const res = await go(url, { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) }).catch(() => { throw new Error(`${app} ${what}: no answer`); });
    if (!res.ok) throw new Error(`${app} ${what}: ${res.status}`);
    return ((await res.json().catch(() => null)) ?? {}) as Json;
  };
  const form = new URLSearchParams({
    grant_type: "authorization_code", code: back.code, redirect_uri: backAt(site, app), ...(d.pkce ? { code_verifier: word } : {}),
    ...(d.basic === true ? {} : { client_id: keys.id }), ...(d.basic ? {} : { client_secret: keys.secret }),
  });
  const given = await json("sign-in", d.token, {
    method: "POST", body: form.toString(),
    headers: { ...about, "Content-Type": "application/x-www-form-urlencoded", ...(d.basic ? { Authorization: `Basic ${Buffer.from(`${enc(keys.id)}:${enc(keys.secret)}`).toString("base64")}` } : {}) },
  });
  const key = given.access_token;
  if (typeof key !== "string" || !key) return null;
  return { ...given, who: d.who ? await json("who", d.who, { headers: { ...about, Authorization: `${d.bearer ?? "Bearer"} ${key}` } }) : cameAlong(given.id_token, d.sender!, keys.id) };
}
/** Who they are, said in the same answer as the key. We asked the app itself for it, over https, so its seal needs no second look. That it is for us and still good does. */
function cameAlong(token: unknown, sender: string, us: string): Json {
  try {
    const said = JSON.parse(Buffer.from(`${token}`.split(".")[1], "base64url").toString("utf8"));
    return said.iss === sender && [said.aud].flat().map(String).includes(us) && Number(said.exp) * 1_000 > Date.now() ? said : {};
  } catch { return {}; }
}
const enc = encodeURIComponent;
