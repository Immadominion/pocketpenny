/* Stands in for Sendblue, so Penny on iMessage can be tried without an account or a phone.
   It plays the people and prints both sides. The payments are real test payments.

   It starts Penny itself, puts its address on the pretended account with imessage-webhook.mjs,
   pulls her plug while money is moving, and at the end compares what everybody has with the
   public ledger. It also looks for a phone number in everything she printed and kept.
   Build first, and stop your own Penny:

     npm run build
     node scripts/pretend-sendblue.mjs
     node scripts/pretend-sendblue.mjs "ada: send maya 20 for dinner" "ada: yes" "plug 1500"

   "ada: ..." is a text from Ada's phone. In front of the colon can stand what goes wrong with it:
   "ada by sms", "ada in a group", "ada twice", "ada late" (told only after her next one),
   "ada unheard" (never told, only in Sendblue's list), "ada forged" (not from Sendblue at all),
   "ada quick" (her next text comes a second later).
   "plug 1500" stops the server that many milliseconds after the last line, and starts it again.
   "away" stops it until "back". "sendblue breaks 3" gives no to her next three texts, and
   "the next text is lost" takes one and never brings it. Whoever texts "stop" gets nothing
   until "start". "app ..." is Leo texting in Penny's own app, and "link leo" puts Ada's chat
   on that same account, with a code from the app.

   The numbers are from the range that is kept for films, so nobody has them. */

import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { ownPenny, pause } from "./own-penny.mjs";

const script = process.argv.length > 2 ? process.argv.slice(2) : [
  "ada: hi", "ada: send maya 20 for dinner", "ada: actually make it 10",
  // none of these is a yes from Ada
  "ada by sms: yes", "ada forged: yes", "ada in a group: yes", "ada: Loved “$10 to Maya for dinner. She gets €9.34. Send it?”",
  "ada twice: yes",
  // she changed it, and only her yes gets here
  "ada: send dad 5", "ada late: make it 4", "ada: yes", "ada: yes",
  // the plug is pulled just after the yes, once the money is on its way, and before a text is read
  "ben: send sam 3", "ben: yes", "plug 60", "ben: send mei 2", "ben: yes", "plug 2600",
  "ada: send dad 1", "away", "ada unheard: make it 2", "back", "ada: yes",
  // Sendblue has a bad day
  "ada: how much do i have left", "sendblue breaks 6", "ada: send dad 6", "the next text is lost", "ada: make it 7", "ada: yes", "ada: yes",
  // stop, while the money is on its way
  "ben: send sam 1", "ben quick: yes", "ben: stop", "ben: start",
  // over the limit there is no way around a face
  "ada: send dad 60", "ada: yes", "ada: no",
  // and the same account as the app
  "link leo", "ada: yes", "ada: it's mine", "app send ravi 4", "app yes", "ada: who did i pay",
];

const PENNY = "+12025550100", people = { ada: "+12025550101", ben: "+12025550102" };
const API = "http://localhost:5299", SITE = "https://penny.test";
const keys = { SENDBLUE_API_KEY: "pretend-key", SENDBLUE_API_SECRET: "pretend-secret", SENDBLUE_NUMBER: PENNY, SENDBLUE_WEBHOOK_SECRET: randomBytes(32).toString("hex"), SENDBLUE_API_URL: API };

let printed = "", ready = () => {}, up = false;
const own = ownPenny({
  port: 5214, name: "imessage", env: { ...keys, TELEGRAM_BOT_TOKEN: "" },
  heard: (d) => { printed += d; if (/ready for texts/.test(`${d}`)) ready(); },
});
const start = async () => { await own.start(() => new Promise((r) => { ready = r; })); up = true; };
const stop = async () => { up = false; await own.stop(); };

// ---------- what Sendblue does ----------

const hooks = [], inbox = [], out = [], hushed = new Set();
let breaks = 0, lose = false, lastHeard = Date.now();
const print = (who, words) => console.log(`${who.padEnd(14)} ${words.replaceAll("\n", "\n".padEnd(16))}`);
const nameOf = (number) => Object.keys(people).find((n) => people[n] === number) ?? "nobody";

const answers = {
  "GET /api/account/webhooks": () => [200, { status: "OK", webhooks: { receive: hooks, globalSecret: null, signingMode: "legacy" } }],
  "POST /api/account/webhooks": ({ webhooks }) => { hooks.push(...webhooks); return [200, { status: "OK" }]; },
  "DELETE /api/account/webhooks": ({ webhooks }) => { for (const url of webhooks) hooks.splice(hooks.findIndex((w) => (w.url ?? w) === url), 1); return [200, { status: "OK" }]; },
  "POST /api/send-message"({ number, from_number, content }) {
    if (from_number !== PENNY) return [400, { status: "ERROR", error_key: "INVALID_FROM_NUMBER", error_message: `not yours: ${from_number}` }];
    if (hushed.has(number)) { print("Sendblue", `(${nameOf(number)} said stop: ${content.split("\n")[0]})`); return [400, { status: "DECLINED", error_key: "OPTED_OUT", opted_out: true, error_message: `${number} opted out` }]; }
    if (breaks > 0) { breaks--; print("Sendblue", `(says no: ${content.split("\n")[0]})`); return [503, { status: "ERROR", error_message: `could not reach ${number}` }]; }
    const m = { message_handle: randomUUID(), number, content, at: Date.now(), status: lose ? "ERROR" : "SENT" };
    print(lose ? "Sendblue" : `Penny > ${nameOf(number)}`, lose ? `(takes it, and loses it: ${content})` : content);
    lose = false;
    out.push(m);
    lastHeard = Date.now();
    return [202, { status: "QUEUED", message_handle: m.message_handle, error_code: null }];
  },
  "POST /api/send-typing-indicator": () => [200, { status: "OK" }],
  "GET /api/status"(_, q) {
    const m = out.find((x) => x.message_handle === q.get("handle"));
    return m ? [200, { message_handle: m.message_handle, status: Date.now() - m.at < 400 ? "QUEUED" : m.status, error_code: m.status === "ERROR" ? 10001 : null }] : [404, {}];
  },
  "GET /api/v2/messages": (_, q) => [200, { status: "OK", data: inbox.filter((m) => m.service === q.get("service") && m.date_sent >= q.get("created_at_gte")).reverse() }],
};
createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const url = new URL(req.url, API), known = req.headers["sb-api-key-id"] === keys.SENDBLUE_API_KEY && req.headers["sb-api-secret-key"] === keys.SENDBLUE_API_SECRET;
  const run = answers[`${req.method} ${url.pathname}`];
  const [status, said] = !known ? [401, {}] : run ? run(body ? JSON.parse(body) : {}, url.searchParams) : [404, {}];
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(said));
}).listen(5299, "127.0.0.1");

/** Tells every webhook, the way Sendblue does: three more tries when the server is broken, but sooner than they would. */
async function tell(m) {
  for (const { url, secret } of hooks) for (let n = 0; n < 4; n++) {
    const status = await fetch(url.replace(SITE, own.site), { method: "POST", headers: { "Content-Type": "application/json", "sb-signing-secret": secret }, body: JSON.stringify(m) }).then((r) => r.status, () => 0);
    if (status === 200) break;
    if (status === 410) throw new Error("Penny answered 410, so Sendblue would forget her");
    if (status && status < 500) throw new Error(`Penny refused a text: ${status}`);
    await pause(3_000);
  }
}

// ---------- what people do ----------

let late;
const text = (who, content, more = {}) => ({
  accountEmail: "someone@example.test", content, is_outbound: false, status: "RECEIVED", message_handle: randomUUID(), date_sent: new Date().toISOString(),
  from_number: people[who], number: people[who], to_number: PENNY, sendblue_number: PENNY, media_url: "", message_type: "message", group_id: "", participants: [people[who], PENNY],
  service: "iMessage", ...more,
});

/** Answers with whether Penny is expected to say something. */
async function step(line) {
  const [, name, how, words] = /^(ada|ben)(?: (by sms|in a group|twice|late|unheard|forged|quick))?: (.+)$/s.exec(line) ?? [];
  if (name) {
    const m = text(name, words, how === "by sms" ? { service: "SMS" } : how === "in a group" ? { group_id: "g1", message_type: "group" } : {});
    if (how === "forged") {
      const { url, secret } = hooks[0], at = url.replace(SITE, own.site), body = JSON.stringify(m);
      const tries = [[at, "x".repeat(64)], [at, undefined], [`${at}x`, secret], [`${own.site}/api/imessage/x`, "x".repeat(64)]];
      const said = await Promise.all(tries.map(([to, header]) => fetch(to, { method: "POST", headers: { "Content-Type": "application/json", ...(header ? { "sb-signing-secret": header } : {}) }, body }).then((r) => r.status)));
      print("(refused)", said.join(" "));
      if (said.some((s) => s !== 404)) throw new Error("a forged text got in");
      return false;
    }
    inbox.push(m);
    if (/^(stop|cancel|end|quit)$/i.test(words)) hushed.add(people[name]);
    if (/^start$/i.test(words)) hushed.delete(people[name]);
    if (how === "late") { late = m; return false; }
    if (how === "unheard") return false;
    await Promise.all([tell(m), ...(how === "twice" ? [tell(m)] : [])]);
    if (late) { const before = late; late = undefined; await pause(4_000); lastHeard = Infinity; await tell(before); return true; }
    return how !== "in a group" && !/^Loved /.test(words) && !hushed.has(people[name]);
  }
  const breaking = /^sendblue breaks (\d+)$/.exec(line), inApp = /^app (.+)$/.exec(line), link = /^link (leo|maya)$/.exec(line);
  if (breaking) breaks = Number(breaking[1]);
  else if (line === "the next text is lost") lose = true;
  else if (line === "away") await stop();
  else if (line === "back") { await start(); return true; }
  else if (link) {
    const m = text("ada", (await own.app({ do: "link", side: link[1] })).code.code);
    inbox.push(m);
    await tell(m);
    return true;
  } else if (inApp) {
    let view = await own.app({ do: "text", from: "leo", text: inApp[1] });
    while (view.moving) { await pause(700); view = await own.app(); }
    const last = view.leo.findLast((l) => l.from !== "me");
    print("in the app", `${last.kind === "text" ? last.text : last.status}   ($${view.balance / 100} left, linked to ${JSON.stringify(view.linked)})`);
  } else throw new Error(`what is "${line}"?`);
  return false;
}

/** The next line goes once Penny has answered and been quiet for a moment. Money takes a while, and she says nothing until it is there. */
async function quiet(answer) {
  const started = Date.now();
  while (Date.now() - started < 150_000 && (lastHeard === Infinity ? Date.now() - started < (answer ? 60_000 : 2_500) : Date.now() - lastHeard < 2_500)) await pause(200);
  if (answer && lastHeard === Infinity) print("", "(no answer)");
}

await start();
/** The one-off script, on the pretended account. The second time it has nothing to do. */
for (const want of [/^Set\./, /^Already set/]) {
  const said = await new Promise((r) => {
    const p = spawn(process.execPath, ["scripts/imessage-webhook.mjs", SITE], { env: { ...process.env, ...keys, PENNY_PRETEND: "1" } });
    let all = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { all += d; });
    p.once("exit", () => r(all));
  });
  print("webhook", said.trim());
  if (!want.test(said) || hooks.length !== 1) throw new Error("the webhook was not set");
  for (const name of ["SENDBLUE_API_KEY", "SENDBLUE_API_SECRET", "SENDBLUE_WEBHOOK_SECRET"]) if (said.includes(keys[name])) throw new Error(`it printed ${name}`);
  if (said.includes(hooks[0].url)) throw new Error("it printed the whole address");
}
await pause(45_000);
console.log("Accounts are ready.");

for (const [i, line] of script.entries()) {
  if (/^plug \d+$/.test(line)) continue;
  console.log(`\n> ${line}`);
  lastHeard = Infinity;
  let answer = await step(line);
  const plug = /^plug (\d+)$/.exec(script[i + 1] ?? "");
  if (plug) {
    await pause(Number(plug[1]));
    await stop();
    console.log(`> the server is stopped ${plug[1]} ms later, and started again`);
    lastHeard = Infinity;
    await start();
    answer = true;
  }
  if (/^\w+ quick:/.test(line)) await pause(1_000);
  else if (up) await quiet(answer);
}

// ---------- the ledger's word against Penny's, and what she gave away ----------

if (up) await stop();
console.log("");
const { wrong, rows, close } = await own.compare((chat) => chat.from ?? "the app");
const locked = rows("imessage number").length, words = rows("imessage text").filter((t) => t.text).length;
close();
const kept = readdirSync(own.home).filter((f) => f.startsWith("penny.db")).map((f) => readFileSync(join(own.home, f)).toString("latin1")).join("");
const leaks = Object.values(people).flatMap((n) => [n, n.slice(2)]).filter((n) => printed.includes(n) || kept.includes(n));
console.log(leaks.length ? "WRONG: a phone number was printed or kept." : "Right: no phone number in what she printed or in her file.");
console.log(`Numbers locked away: ${locked}. Texts whose words are still kept: ${words}. Its folder: ${own.home}`);
process.exit(wrong || leaks.length ? 1 : 0);
