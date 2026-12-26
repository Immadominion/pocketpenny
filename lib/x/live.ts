import { accounts, members } from "../accounts/live.ts";
import { DOORS, keysOf } from "../apps/signin.ts";
import { keep } from "../keep.ts";
import { sealed, unsealed } from "../pay/keys.ts";
import { createApi, Lost, passIn, XSaid, type Pass } from "./api.ts";
import { createBot, idAt } from "./bot.ts";

/** Penny's own account on X: what it is called, and what lets us speak as it, sealed. `lost`: X does not take that anymore. */
type Penny = { id: string; name: string; box: string; lost?: true };
const KIND = "x", ID = "penny";
const store = globalThis as typeof globalThis & { __x?: { stop(): void } };
const kept = () => keep().get<Penny>(KIND, ID);
const put = (p: Penny) => keep().put(KIND, ID, p);

/** To post as Penny, and to go on doing so when nobody is there to sign in again. */
export const PENNY_ASKS = "tweet.read users.read tweet.write offline.access";
/** What X calls Penny, while she is there. */
export const xName = () => { const p = keysOf("x") && store.__x ? kept() : undefined; return p && !p.lost ? p.name : undefined; };
/** The same for whoever runs this, who also has to hear that it stopped. Undefined when there is no way to connect one. */
export const pennyOnX = (): { name?: string; lost?: true } | undefined => { if (!keysOf("x")) return; const p = kept(); return p ? { name: p.name, ...(p.lost ? { lost: p.lost } : {}) } : {}; };

/** Somebody just signed in as Penny. Answers with what is wrong with that, for the page to put in words. */
export function connectPenny(said: Record<string, any>): "penny" | "person" | undefined {
  const pass = passIn(said), who = DOORS.x!.read(said.who ?? {}, { id: "", secret: "" });
  if (!pass || typeof who?.uid !== "string" || !/^\d{1,19}$/.test(who.uid) || typeof who.name !== "string" || !`${said.scope}`.split(" ").includes("tweet.write")) return "penny";
  // she answers in public from it, so it must not be the account somebody lives in
  if (members().names.byUid("x", who.uid)) return "person";
  put({ id: who.uid, name: who.name, box: sealed(JSON.stringify(pass)) });
  // nothing from before she was there
  keep().put(`x ${who.uid}`, "after", { id: idAt(Date.now()) });
  startX();
}
export function disconnectPenny() { store.__x?.stop(); keep().drop(KIND, ID); }

/** Puts Penny on X, once her account there is connected. Called again, it starts over. */
export function startX() {
  store.__x?.stop();
  const keys = keysOf("x"), penny = kept();
  if (!keys || !penny) return;
  if (penny.lost) return console.error("pocketpenny on x: Penny's account has to be connected again, on the You page.");
  let on = true, nap: NodeJS.Timeout | undefined, wake: (() => void) | undefined;
  store.__x = { stop() { on = false; clearTimeout(nap); wake?.(); store.__x = undefined; } };
  const wait = (ms: number) => new Promise<void>((r) => { wake = r; nap = setTimeout(r, ms); nap.unref(); });
  const change = (more: Partial<Penny>) => { const p = kept(); if (on && p?.id === penny.id) put({ ...p, ...more }); };

  void (async () => {
    const api = createApi({ keys, pass: () => { const p = kept(); return p && (JSON.parse(unsealed(p.box)) as Pass); }, keepPass: (p) => change({ box: sealed(JSON.stringify(p)) }) });
    const bot = createBot({ accounts: accounts(), names: members().names, api, keep: keep(), me: { id: penny.id, name: penny.name }, renamed: (name) => change({ name }), on: () => on });
    console.log("pocketpenny on x: reading what people post to Penny");
    accounts().warmUp();
    for (let n = 1, trouble = 0; on; n++) {
      let rest = 20_000;
      try {
        await bot.look();
        trouble = 0;
        if (n % 200 === 0) bot.tidy();
      } catch (e) {
        if (!on) return;
        if (e instanceof Lost) {
          change({ lost: true });
          console.error("pocketpenny on x: X wants Penny's account connected again, on the You page. Until then nobody can pay with a post.");
          return store.__x?.stop();
        }
        const said = e instanceof XSaid ? e : undefined;
        if (trouble++ === 0) console.error(`pocketpenny on x: ${said?.message ?? "failed"}${said?.code === 402 ? ". Add credit at console.x.com" : ""}`);
        // out of credit, or something that will not mend by itself: no hurry
        rest = said?.until ? Math.min(Math.max(said.until - Date.now(), 5_000), 900_000) : said && said.code >= 400 && said.code < 500 && said.code !== 429 ? 600_000 : Math.min(20_000 * 2 ** trouble, 600_000);
      }
      await wait(rest);
    }
  })().catch((e) => console.error("pocketpenny on x:", e instanceof Error ? e.name : "failed"));
}
