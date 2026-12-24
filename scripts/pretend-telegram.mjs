/* Stands in for Telegram's servers, so the bot can be tried without a token.
   It plays the people and prints both sides. The payments are real test payments.

   One person, alone with Penny:

     node scripts/pretend-telegram.mjs
     TELEGRAM_BOT_TOKEN=1:pretend-token-pretend-token-pretend TELEGRAM_API_URL=http://localhost:5299 npm start

   A line starting with "tap" presses that button under the newest message that has it.
   "forward" passes the words on as somebody else's, and "old tap" presses the first Yes ever shown.
   "app ..." is Leo texting in Penny's own app. "link leo" or "link maya" puts this chat on that same
   account, with a code from the app:

     node scripts/pretend-telegram.mjs "link maya" "tap It's mine" "app send maya 20 for dinner" "app yes" "who paid me"

   Friends in a group. This one starts Penny itself, pulls her plug while money is moving, and at the
   end compares what everybody has with the public ledger. Build first, and stop your own Penny:

     npm run build
     node scripts/pretend-telegram.mjs group
     node scripts/pretend-telegram.mjs group "joel alone: /start" "ada alone: /start" "joel > ada: /pay 10" "joel: tap Yes" "plug 1500"

   "joel: ..." is said in the group, "joel > ada: ..." answers her newest message there, "joel > penny:"
   answers Penny's, and "joel alone: ..." is his own chat. "plug 1500" stops the server that many
   milliseconds after the last line, and starts it again. "ada leaves", "ben is now Ada" and "group moves"
   do what they say. Telegram's rule is kept: Penny gets commands and replies to her, never the talk. */

import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const inGroup = process.argv[2] === "group";
const lines = process.argv.slice(inGroup ? 3 : 2);
const script = lines.length ? lines : inGroup ? [
  "penny joins", "joel: anyone hungry?", "joel alone: /start", "ada alone: /start",
  // a friend pays a friend, and nobody else can say yes to it
  "ada: lunch was 10 each", "joel > ada: /pay 10 for lunch", "eve: tap Yes", "ben > penny: yes", "joel: tap Yes",
  "ada alone: how much do i have", "joel: /pay how much do i have left",
  // the plug is pulled just after the yes, and again once the money is on its way
  "ada: /pay @joel 3", "ada: tap Yes", "plug 60", "joel: /pay ada 4 for coffee", "joel: tap Yes", "plug 2600",
  // somebody who is not on Penny yet, and has no @username
  "ben: me too", "joel > ben: /pay 5", "joel > penny: yes", "ben alone: /start", "joel: tap Yes",
  // two at once, a friend's name taken by somebody else, and somebody who left
  "joel: /pay @ada_o 2", "ada: /pay [Ben](9) 6", "together: joel tap Yes, ada tap Yes, joel tap Yes",
  "ben is now Ada", "joel: /pay ada 1", "joel > penny: @ada_o", "ada leaves", "joel: tap Yes",
  // the group grows and gets a new id
  "joel: /pay [Ben](9) 1", "group moves", "joel: old tap Yes", "joel: /pay@pretend_penny [Ben](9) 1", "joel: tap Yes", "plug 1200",
] : [
  "/start", "send maya 20 for dinner", "actually make it 10", "old tap Yes", "forward yes", "tap Yes",
  "did maya get it", "send dad 60", "5", "yh", "how much do i have left",
];

const PORT = 5214, SITE = inGroup ? `http://127.0.0.1:${PORT}` : process.env.PENNY_URL ?? "http://127.0.0.1:5210";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const penny = { id: 1, is_bot: true, first_name: "Penny", username: "pretend_penny" };
const people = {
  joel: { id: 11, is_bot: false, first_name: "Joel", username: "joel" },
  ada: { id: 7, is_bot: false, first_name: "Ada", ...(inGroup ? { last_name: "Obi", username: "ada_o" } : {}) },
  ben: { id: 9, is_bot: false, first_name: "Ben", last_name: "Hill" },
  eve: { id: 13, is_bot: false, first_name: "Eve", username: "eve" },
};
const gone = new Set();
let group = { id: -500, type: "group" };

const shown = [], pending = [];
let id = 1, update = 1, wake = () => {}, firstYes, lastHeard = Date.now(), arrived = () => {};
const buttonsOf = (p) => p.reply_markup?.inline_keyboard?.flat() ?? [];
const whose = (chat) => (chat < 0 ? "group" : Object.keys(people).find((n) => people[n].id === chat));
const print = (who, m) => console.log(`${(inGroup ? `${whose(m.chat)}: ${who}` : who).padEnd(inGroup ? 13 : 6)} ${m.text}${m.buttons?.length ? `   [${m.buttons.map((b) => b.url ? `${b.text} ${b.url}` : b.text).join("] [")}]` : ""}`);
const at = (p) => shown.find((m) => m.message_id === p.message_id && m.chat === p.chat_id);
class No extends Error { constructor(what, parameters) { super(what); this.parameters = parameters; } }

const methods = {
  getMe: () => ({ ...penny, can_join_groups: true, can_read_all_group_messages: false }),
  async getUpdates({ offset = 0, timeout = 0 }) {
    arrived();
    while (pending[0]?.update_id < offset) pending.shift();
    if (!pending.length) await new Promise((r) => { wake = r; setTimeout(r, timeout * 1_000); });
    return [...pending];
  },
  sendMessage(p) {
    if (p.chat_id < 0 && p.chat_id !== group.id) throw new No("Bad Request: group chat was upgraded to a supergroup chat", { migrate_to_chat_id: group.id });
    const m = { message_id: id++, chat: p.chat_id, text: p.text, buttons: buttonsOf(p), from: penny };
    shown.push(m);
    if (m.buttons.some((b) => b.text === "Yes")) firstYes ??= { ...m };
    lastHeard = Date.now();
    print("Penny", m);
    return m;
  },
  editMessageText(p) {
    const m = at(p);
    if (!m) throw new No("Bad Request: message to edit not found");
    Object.assign(m, { text: p.text, buttons: buttonsOf(p) });
    lastHeard = Date.now();
    print("edit", m);
    return m;
  },
  editMessageReplyMarkup(p) {
    if (!at(p)) throw new No("Bad Request: message to edit not found");
    return Object.assign(at(p), { buttons: buttonsOf(p) });
  },
  answerCallbackQuery(p) {
    lastHeard = Date.now();
    if (p.text) console.log(`${"only they see".padEnd(13)} ${p.text}`);
    return true;
  },
  getChatMember({ user_id }) {
    const [name, user] = Object.entries(people).find(([, p]) => p.id === user_id) ?? [];
    if (!user) throw new No("Bad Request: user not found");
    return { status: gone.has(name) ? "left" : "member", user };
  },
};

createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const run = methods[req.url.split("/").at(-1)] ?? (() => true);
  res.setHeader("Content-Type", "application/json");
  try { res.end(JSON.stringify({ ok: true, result: await run(body ? JSON.parse(body) : {}) })); }
  catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error_code: 400, description: e.message, parameters: e.parameters }));
  }
}).listen(5299, "127.0.0.1", () => { if (!inGroup) console.log("Waiting for Penny on http://localhost:5299"); });

const push = (u) => { pending.push({ update_id: update++, ...u }); wake(); };
const moving = () => shown.some((m) => /^(Sending|Still on its way):/.test(m.text) && (m.chat > 0 || m.chat === group.id));
const now = () => Math.floor(Date.now() / 1_000);

// ---------- Penny herself, when this script is the one that starts her ----------

const home = inGroup ? mkdtempSync(join(tmpdir(), "penny-group-")) : "";
if (inGroup && existsSync(".penny-seed")) copyFileSync(".penny-seed", join(home, ".penny-seed"));
let server;
async function start() {
  const listening = new Promise((r) => { arrived = r; });
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", `${PORT}`], {
    env: { ...process.env, PENNY_DATA: home, TELEGRAM_BOT_TOKEN: "1:pretend-token-pretend-token-pretend", TELEGRAM_API_URL: "http://localhost:5299" },
    stdio: ["ignore", "ignore", "pipe"],
  });
  server.stderr.on("data", (d) => process.stdout.write(`server        ${d}`));
  await Promise.race([listening, pause(40_000).then(() => { throw new Error("Penny did not start"); })]);
}
const stop = () => new Promise((r) => { server.once("exit", r); server.kill("SIGKILL"); });

// ---------- Leo's phone, with Penny's own app on it ----------

let cookie = "", seen;
async function app(body) {
  const res = await fetch(`${SITE}/api/penny`, {
    method: body ? "POST" : "GET", headers: { cookie, origin: SITE, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify({ ...body, seen }) } : {}),
  });
  cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  if (!res.ok) throw new Error(`the app got ${res.status}`);
  const view = await res.json();
  seen = view.waiting?.id;
  return view;
}

// ---------- what people do ----------

/** Marks @names and [Name](id) the way Telegram does. */
function written(raw) {
  const entities = [];
  let text = "";
  for (const part of raw.split(/(\[[^\]]+\]\(\d+\)|@\w+)/)) {
    const picked = /^\[([^\]]+)\]\((\d+)\)$/.exec(part);
    if (picked) entities.push({ type: "text_mention", offset: text.length, length: picked[1].length, user: Object.values(people).find((p) => p.id === Number(picked[2])) });
    else if (part.startsWith("@")) entities.push({ type: "mention", offset: text.length, length: part.length });
    text += picked ? picked[1] : part;
  }
  return { text, ...(entities.length ? { entities } : {}) };
}
function say(name, raw, chat, { to, forward } = {}) {
  const from = people[name], said = { message_id: id++, date: now(), chat, from, ...written(raw), ...(forward ? { forward_origin: { type: "user" } } : {}) };
  // a command that names no bot goes to the bot that spoke last
  const last = shown.findLast((m) => m.chat === chat.id && m.from.is_bot);
  const answers = to && shown.findLast((m) => m.chat === chat.id && m.from.id === to.id);
  if (to && !answers) throw new Error(`there is nothing of theirs to answer: ${name} > ${raw}`);
  if (answers) said.reply_to_message = { message_id: answers.message_id, date: now(), chat, from: answers.from, text: answers.text };
  shown.push({ message_id: said.message_id, chat: chat.id, text: said.text, buttons: [], from });
  if (chat.id > 0 || (said.text.startsWith("/") && last?.from === penny) || /^\/\w+@pretend_penny\b/.test(said.text) || to === penny) push({ message: said });
  else console.log(`${"".padEnd(13)} (Penny is not told)`);
}
function tap(name, button, chat, old) {
  const under = old ? firstYes : shown.findLast((m) => m.chat === chat.id && m.buttons.some((b) => b.text === button) && !(chat.id < 0 && mine(name) && !mine(name).includes(m)));
  push({ callback_query: {
    id: String(update), from: people[name], data: under?.buttons.find((b) => b.text === button).callback_data,
    message: { message_id: under?.message_id, chat: under ? { ...chat, id: under.chat } : chat },
  } });
}
/** The read-backs under this person's own messages, when there are any. */
const mine = (name) => {
  const own = shown.filter((m) => m.asker === name && m.buttons.length);
  return own.length ? own : undefined;
};
const send = methods.sendMessage;
methods.sendMessage = (p) => Object.assign(send(p), { asker: Object.keys(people).find((n) => shown.some((m) => m.message_id === p.reply_parameters?.message_id && m.from === people[n])) });

async function quiet() {
  // the next line goes once Penny has been quiet for a moment and nothing is on its way
  const started = Date.now();
  while (Date.now() - started < 150_000 && (lastHeard === Infinity ? Date.now() - started < 4_000 : Date.now() - lastHeard < 1_500 || moving())) await pause(200);
}

async function step(line) {
  const [, name, alone, to, words] = /^(\w+)( alone)?(?: > (\w+))?: (.+)$/.exec(line) ?? [];
  const who = inGroup ? name : "ada", chat = inGroup && !alone ? group : { id: people[who]?.id, type: "private" }, what = inGroup ? words : line;
  const inApp = !inGroup && /^app (.+)$/.exec(line), link = !inGroup && /^link (leo|maya)$/.exec(line);
  if (inApp || link) {
    if (!cookie) await app();
    if (link) return say("ada", `/start ${(await app({ do: "link", side: link[1] })).code.code.replace("-", "")}`, chat);
    let view = await app({ do: "text", from: "leo", text: inApp[1] });
    while (view.moving) { await pause(700); view = await app(); }
    const last = view.leo.findLast((l) => l.from !== "me");
    console.log(`app    Penny: ${last.kind === "text" ? last.text : last.status}   ($${view.balance / 100} left, linked to ${JSON.stringify(view.linked)})`);
    lastHeard = Date.now();
    return;
  }
  if (inGroup && !name) {
    const [, person, does] = /^(\w+) (joins|leaves|moves|is now (?:\w+))$/.exec(line) ?? [];
    if (line === "penny joins") push({ my_chat_member: { chat: group, from: people.joel, date: now(), old_chat_member: { status: "left", user: penny }, new_chat_member: { status: "member", user: penny } } });
    else if (does === "leaves") gone.add(person);
    else if (does?.startsWith("is now")) people[person] = Object.assign(people[person], { first_name: does.slice(7), last_name: undefined });
    else if (line === "group moves") {
      const old = group;
      group = { id: -1_000_500, type: "supergroup" };
      push({ message: { message_id: id++, date: now(), chat: old, from: people.joel, migrate_to_chat_id: group.id } });
      push({ message: { message_id: id++, date: now(), chat: group, from: people.joel, migrate_from_chat_id: old.id } });
    } else throw new Error(`what is "${line}"?`);
    return;
  }
  if (name === "together") return words.split(", ").forEach((one) => { const [n, , ...b] = one.split(" "); tap(n, b.join(" "), group); });
  if (!people[who]) throw new Error(`who is "${line}"?`);
  const press = /^(old )?tap (.+)$/.exec(what), forward = /^forward (.+)$/.exec(what);
  if (press) tap(who, press[2], chat, !!press[1]);
  else say(who, forward?.[1] ?? what, chat, { forward: !!forward, to: to === "penny" ? penny : people[to] });
}

if (inGroup) { await start(); await pause(45_000); console.log("Accounts are ready."); }
else await new Promise((r) => { arrived = r; });
for (const [i, line] of script.entries()) {
  if (/^plug \d+$/.test(line)) continue;
  console.log(inGroup ? `\n> ${line}` : /^app /.test(line) ? `app    Leo: ${line.slice(4)}` : `Ada    ${line}`);
  lastHeard = Infinity;
  await step(line);
  const plug = /^plug (\d+)$/.exec(script[i + 1] ?? "");
  if (plug) {
    await pause(Number(plug[1]));
    await stop();
    console.log(`> the server is stopped ${plug[1]} ms later, and started again`);
    await start();
    lastHeard = Date.now() + 2_000;
  }
  await quiet();
}
const yeses = shown.filter((m) => m.buttons.some((b) => b.text === "Yes")).length;
if (!inGroup) { console.log(`Yes buttons left: ${yeses}`); process.exit(0); }

// ---------- the ledger's word against Penny's ----------

await stop();
const { DatabaseSync } = await import("node:sqlite");
const { balanceOf, net } = await import("../lib/pay/stellar.ts");
const db = new DatabaseSync(join(home, "penny.db"));
const rows = (kind) => db.prepare("SELECT id, value FROM kept WHERE kind = ?").all(kind).map((r) => JSON.parse(r.value));
console.log("");
let wrong = 0;
for (const chat of rows("chat")) {
  const name = Object.keys(people).find((n) => chat.from === `tg${people[n].id}`);
  let holds;
  for (let n = 1; holds == null; n++) try { holds = Number(await balanceOf(net.dollar.contract, chat.visitor.account)) / 100_000; } catch (e) { if (n === 8) throw e; await pause(1_000 * n); }
  const right = holds === chat.account.balance;
  if (!right) wrong++;
  console.log(`${right ? "Right" : "WRONG"}: ${name} has $${chat.account.balance / 100} says Penny, $${holds / 100} says the ledger. ${chat.account.sent.length} sent, ${chat.account.got?.length ?? 0} got.`);
}
console.log(`Yes buttons left: ${yeses}. Kept about groups: ${rows("telegram 1 chat group").length}. Its folder: ${home}`);
db.close();
process.exit(wrong ? 1 : 0);
