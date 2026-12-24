/* Tells Sendblue where to bring Penny's texts. Run it once, when Penny is online with the
   four SENDBLUE_ variables, and again after changing SENDBLUE_WEBHOOK_SECRET:

     node scripts/imessage-webhook.mjs https://where-penny-lives

   It needs the same four variables Penny has. It never prints them, nor the whole address:
   whoever has that is half way in. Webhooks that are not Penny's are left as they are. */

import { SECRET_LENGTH, pathFor } from "../lib/imessage/door.ts";

const stop = (why) => { console.error(why); process.exit(1); };
const NAMES = ["SENDBLUE_API_KEY", "SENDBLUE_API_SECRET", "SENDBLUE_NUMBER", "SENDBLUE_WEBHOOK_SECRET"];
const [key, secret, , door] = NAMES.map((name) => process.env[name]?.trim());
const missing = NAMES.filter((name) => !process.env[name]?.trim());
if (missing.length) stop(`Missing: ${missing.join(", ")}.`);
if (door.length < SECRET_LENGTH) stop(`SENDBLUE_WEBHOOK_SECRET has to be at least ${SECRET_LENGTH} characters.`);

let site;
try { site = new URL(process.argv[2] ?? process.env.NEXT_PUBLIC_SITE_URL ?? ""); } catch { stop("Say where Penny lives: node scripts/imessage-webhook.mjs https://..."); }
if (site.protocol !== "https:") stop("The address has to start with https.");
const ours = `${site.origin}/api/imessage/`, url = site.origin + pathFor(door);

const base = process.env.SENDBLUE_API_URL?.trim() || "https://api.sendblue.com";
async function ask(method, body) {
  let res;
  try {
    res = await fetch(`${base}/api/account/webhooks`, {
      method, headers: { "sb-api-key-id": key, "sb-api-secret-key": secret, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000), redirect: "error",
    });
  } catch { stop("Sendblue did not answer. Nothing more was changed. Try again."); }
  // what they wrote back could quote what was sent, so only the number is said
  if (!res.ok) stop(res.status === 401 ? "Sendblue does not know this key and secret." : `Sendblue said ${res.status} to ${method}.`);
  return res.json().catch(() => ({}));
}
/** Each webhook for texts that come in, as { url, secret }. */
const list = async () => {
  const { webhooks = {} } = await ask("GET");
  return { all: (webhooks.receive ?? []).map((w) => (typeof w === "string" ? { url: w } : w)), everywhere: webhooks.globalSecret, mode: webhooks.signingMode };
};
const right = ({ all, everywhere }) => all.some((w) => w.url === url && (w.secret ?? everywhere) === door);

// Penny on her side has to be ready first, or Sendblue would only hear no
const there = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "sb-signing-secret": door }, body: "{}", signal: AbortSignal.timeout(20_000) }).then((r) => r.status, () => 0);
if (process.env.PENNY_PRETEND !== "1" && there !== 200) stop(there === 404 ? "Penny is there, but not on iMessage, or with another SENDBLUE_WEBHOOK_SECRET. Give her the same four variables and start her again." : `Penny does not answer at ${site.origin} (${there || "nothing"}).`);

let now = await list();
if (right(now)) console.log("Already set. Nothing was changed.");
else {
  // with the same address but another secret, theirs is replaced, so it goes first
  const same = now.all.filter((w) => w.url === url);
  if (same.length) await ask("DELETE", { webhooks: [url], type: "receive" });
  await ask("POST", { webhooks: [{ url, secret: door }], type: "receive" });
  now = await list();
  if (!right(now)) stop("Sendblue took it, but does not list it. Look under Developer, Webhooks.");
  console.log(`Set. Texts now go to ${ours}…`);
}
const old = now.all.filter((w) => w.url !== url && w.url?.startsWith(ours));
if (old.length) {
  await ask("DELETE", { webhooks: old.map((w) => w.url), type: "receive" });
  console.log(`Took away ${old.length} old one${old.length > 1 ? "s" : ""} of Penny's.`);
}
const others = now.all.length - old.length - 1;
if (others > 0) console.log(`${others} other webhook${others > 1 ? "s" : ""} for incoming texts left alone.`);
if (now.mode && now.mode !== "legacy") console.log(`Careful: this account signs its webhooks another way (${/^[a-z0-9_]{1,40}$/.test(now.mode) ? now.mode : "unknown"}). Penny expects the secret itself in the header, and will refuse the texts. Set it back to legacy with Sendblue.`);
