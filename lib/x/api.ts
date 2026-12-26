/* Talking to X as Penny's own account there. X can write anything in an error, so what is
   passed on from here is a number and one of X's own fixed words, never a text of theirs.

   Endpoints, names and prices are from docs.x.com, December 2026. X charges for every post
   it hands over and every reply, and nothing for an empty answer. */

const API = "https://api.x.com/2";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class XSaid extends Error {
  code: number;
  /** when X said it can be asked again */
  until?: number;
  constructor(code: number, what: string, until?: number) { super(what); this.code = code; this.until = until; }
}
/** X does not take what we have anymore. Somebody has to connect Penny's account again. */
export class Lost extends XSaid { constructor() { super(401, "sign-in: X wants Penny's account connected again"); } }
type Json = Record<string, any>;
/** What lets us speak as Penny. X takes the second one back every time it is used, and gives another. */
export type Pass = { key: string; until: number; again: string };
/** Null when it is not a pass that can be used again. */
export function passIn(said: Json, now = Date.now()): Pass | null {
  const { access_token: key, refresh_token: again, expires_in: lasts } = said;
  return typeof key === "string" && key && typeof again === "string" && again ? { key, again, until: now + (Number(lasts) > 0 ? Number(lasts) : 7_200) * 1_000 } : null;
}

export type Page = { posts: unknown[]; people: Map<string, string>; next?: string };
export type Api = {
  /** Newest first. */
  mentions(of: string, how: { after: string; page?: string; most: number }): Promise<Page>;
  /** `once` names this reply, so that asking twice does not say it twice. */
  reply(to: string, text: string, once: string, without?: string[]): Promise<void>;
};
export type Outside = {
  keys: { id: string; secret: string };
  /** what was kept last, and where a new one goes before it is used */
  pass(): Pass | undefined; keepPass(p: Pass): void;
  go?: typeof fetch; now?: () => number; wait?: (ms: number) => Promise<unknown>;
};
/** The newer names first. A server that does not know them yet says 400, and gets the older ones. */
const ASKS: Record<string, string>[] = [
  { "post.fields": "created_at,display_text_range,entities", expansions: "author_id,in_reply_to_user_id,edit_history_post_ids" },
  { "tweet.fields": "author_id,created_at,display_text_range,edit_history_tweet_ids,entities,in_reply_to_user_id", expansions: "author_id,in_reply_to_user_id" },
];

export function createApi({ keys, pass, keepPass, go = fetch, now = Date.now, wait = pause }: Outside): Api {
  async function ask(what: string, url: string, init: RequestInit): Promise<Json> {
    const res = await go(url, { ...init, redirect: "error", signal: AbortSignal.timeout(20_000) }).catch(() => { throw new XSaid(0, `${what}: no answer`); });
    if (res.ok) return ((await res.json().catch(() => null)) ?? {}) as Json;
    const said = ((await res.json().catch(() => null)) ?? {}) as Json;
    // ".../problems/credits-depleted" is one of a short list, and says it best
    const word = /\/problems\/([a-z-]{3,40})$/.exec(`${said.type}`)?.[1];
    const reset = Number(res.headers.get("x-rate-limit-reset")) * 1_000, after = Number(res.headers.get("retry-after")) * 1_000;
    throw new XSaid(res.status, `${what}: ${res.status}${word ? ` ${word}` : ""}`, res.status === 429 ? (after > 0 ? now() + after : reset > now() ? reset : undefined) : undefined);
  }

  let fresh: Promise<string> | undefined;
  /** One at a time: a second one with the same old pass would lose us both. */
  function key(used?: string): Promise<string> {
    const p = pass();
    if (!p) return Promise.reject(new XSaid(401, "sign-in: nothing to sign in with"));
    if (p.key !== used && p.until - now() > 300_000) return Promise.resolve(p.key);
    return (fresh ??= (async () => {
      const next = passIn(await ask("sign-in", `${API}/oauth2/token`, {
        method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: p.again }).toString(),
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${encodeURIComponent(keys.id)}:${encodeURIComponent(keys.secret)}`).toString("base64")}` },
      }), now());
      if (!next) throw new XSaid(401, "sign-in: no key");
      keepPass(next);
      return next.key;
    })().catch((e) => { throw e instanceof XSaid && (e.code === 400 || e.code === 401) ? new Lost() : e; }).finally(() => { fresh = undefined; }));
  }
  /** With a key that X takes. One it stopped taking early is changed once. */
  async function signed(what: string, url: string, init: RequestInit = {}): Promise<Json> {
    const by = (k: string) => ask(what, url, { ...init, headers: { ...init.headers, Accept: "application/json", Authorization: `Bearer ${k}` } });
    const k = await key();
    try { return await by(k); } catch (e) { if (!(e instanceof XSaid) || e.code !== 401) throw e; }
    return by(await key(k));
  }

  let names = 0;
  return {
    async mentions(of, { after, page, most }) {
      const about = { max_results: `${Math.max(5, Math.min(most, 100))}`, since_id: after, ...(page ? { pagination_token: page } : {}) };
      const get = () => signed("mentions", `${API}/users/${of}/mentions?${new URLSearchParams({ ...about, ...ASKS[names] })}`);
      const said = await get().catch((e) => { if (!(e instanceof XSaid) || e.code !== 400 || names) throw e; names = 1; return get().catch((e2) => { names = 0; throw e2; }); });
      const people = new Map<string, string>();
      for (const u of Array.isArray(said.includes?.users) ? said.includes.users : []) if (typeof u?.id === "string" && typeof u?.username === "string") people.set(u.id, u.username);
      return { posts: Array.isArray(said.data) ? said.data : [], people, ...(typeof said.meta?.next_token === "string" ? { next: said.meta.next_token } : {}) };
    },
    async reply(to, text, once, without = []) {
      const init = {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": once },
        body: JSON.stringify({ text, reply: { in_reply_to_tweet_id: to, ...(without.length ? { exclude_reply_user_ids: without } : {}) } }),
      };
      for (let n = 1; ; n++) {
        try { return void await signed("reply", `${API}/tweets`, init); }
        catch (e) {
          // whatever X answered with is its answer. Only silence, or trouble on its side, is worth another try
          if (!(e instanceof XSaid) || (e.code !== 0 && e.code < 500) || n >= 3) throw e;
          await wait(2 ** n * 1_000);
        }
      }
    },
  };
}
