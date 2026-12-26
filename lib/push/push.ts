/* A knock on a browser's door, with nothing in it. The browser wakes and asks us what it was
   about, so nothing about anybody's money passes through whoever carries the knock. */

import { createHash } from "node:crypto";
import { No } from "../accounts/no.ts";
import type { Keep } from "../keep.ts";
import type { Vapid } from "./vapid.ts";

const KIND = "push";
/** Browsers one account may have. */
const MOST = 8;
type Sub = { chat: string; endpoint: string; at: number };

/* Our server calls whatever address it is handed, so it takes only the ones browsers really give out. */
const HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const UNDER = [".push.apple.com", ".notify.windows.com"];

function clean(endpoint: unknown): string | undefined {
  if (typeof endpoint !== "string" || endpoint.length > 1_000 || !URL.canParse(endpoint)) return;
  const u = new URL(endpoint);
  if (u.protocol !== "https:" || u.username || u.password || u.port) return;
  if (!HOSTS.includes(u.hostname) && !UNDER.some((end) => u.hostname.endsWith(end))) return;
  return u.href;
}
/** Kept under this, because the address itself is as good as a key to that browser. */
const idOf = (endpoint: string) => createHash("sha256").update(endpoint).digest("base64url");

export function createPush(keep: Keep, vapid: Pick<Vapid, "headerFor">, go: typeof fetch = fetch, wait = 1_000) {
  const soon = new Map<string, Promise<void>>();
  const of = (chat: string) => keep.all<Sub>(KIND).filter(([, s]) => s.chat === chat).sort(([, a], [, b]) => a.at - b.at);

  async function one(id: string, endpoint: string) {
    let host = "";
    try {
      host = new URL(endpoint).host;
      const res = await go(endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
        headers: { Authorization: vapid.headerFor(endpoint), TTL: "86400", Urgency: "high", "Content-Length": "0" },
      });
      await res.body?.cancel();
      if (res.status === 404 || res.status === 410) keep.drop(KIND, id);
      else if (!res.ok) console.warn(`pocketpenny: a knock at ${host} got ${res.status}`);
    } catch (e) {
      // only the kind of failure: its words can have the whole address in them
      console.warn(`pocketpenny: a knock at ${host} failed: ${e instanceof Error ? e.name : "unknown"}`);
    }
  }

  return {
    /** One browser asks to be told. Whoever signed in on it last is who it is told about. */
    add(chat: string, sub: unknown): void {
      const endpoint = clean((sub as { endpoint?: unknown } | null | undefined)?.endpoint);
      if (!endpoint) throw new No("This browser can't get notifications.");
      const id = idOf(endpoint), others = of(chat).filter(([other]) => other !== id);
      // later than all of them, even within one millisecond
      keep.put(KIND, id, { chat, endpoint, at: Math.max(Date.now(), (others.at(-1)?.[1].at ?? 0) + 1) } satisfies Sub);
      for (const [old] of others.slice(0, Math.max(0, others.length + 1 - MOST))) keep.drop(KIND, old);
    },
    drop(chat: string, endpoint: string): void {
      const url = clean(endpoint);
      if (url && keep.get<Sub>(KIND, idOf(url))?.chat === chat) keep.drop(KIND, idOf(url));
    },
    /** All but the one they are holding. */
    dropAll(chat: string, but?: string): void {
      const url = clean(but), mine = url && idOf(url);
      for (const [id] of of(chat)) if (id !== mine) keep.drop(KIND, id);
    },
    has: (chat: string): boolean => of(chat).length > 0,
    /** Never throws. Several at once are one: a browser only needs waking once to hear it all. */
    knock(chat: string): Promise<void> {
      let going = soon.get(chat);
      if (!going) {
        going = new Promise<void>((done) => setTimeout(done, wait))
          .then(async () => {
            soon.delete(chat);
            await Promise.all(of(chat).map(([id, s]) => one(id, s.endpoint)));
          })
          .catch((e) => console.warn(`pocketpenny: knocking failed: ${e instanceof Error ? e.name : "unknown"}`));
        soon.set(chat, going);
      }
      return going;
    },
  };
}
export type Push = ReturnType<typeof createPush>;
