/* Stands in for Telegram's servers, so the bot can be tried without a token.
   It plays one person texting Penny and prints both sides. The payments are real test payments.

     node scripts/pretend-telegram.mjs
     TELEGRAM_BOT_TOKEN=1:pretend-token-pretend-token-pretend TELEGRAM_API_URL=http://localhost:5299 npm start

   A line starting with "tap" presses that button under the newest message that has it.
   "forward" passes the words on as somebody else's, and "old tap" presses the first Yes ever shown.
   "app ..." is Leo texting in Penny's own app. "link leo" or "link maya" puts this chat on that same
   account, with a code from the app:

     node scripts/pretend-telegram.mjs "link maya" "tap It's mine" "app send maya 20 for dinner" "app yes" "who paid me" */

import { createServer } from "node:http";

const lines = process.argv.slice(2);
const script = lines.length ? lines : [
  "/start", "send maya 20 for dinner", "actually make it 10", "old tap Yes", "forward yes", "tap Yes",
  "did maya get it", "send dad 60", "5", "yh", "how much do i have left",
];
const SITE = process.env.PENNY_URL ?? "http://127.0.0.1:5210";
const me = { id: 7, is_bot: false, first_name: "Ada" }, chat = { id: 7, type: "private" };
const shown = new Map(), pending = [];
let id = 1, update = 1, wake = () => {}, firstYes, lastHeard = Date.now();
const buttonsOf = (p) => p.reply_markup?.inline_keyboard?.flat() ?? [];
const print = (who, m) => console.log(`${who.padEnd(6)} ${m.text}${m.buttons?.length ? `   [${m.buttons.map((b) => b.url ? `${b.text} ${b.url}` : b.text).join("] [")}]` : ""}`);

const methods = {
  getMe: () => ({ id: 1, is_bot: true, username: "pretend_penny" }),
  async getUpdates({ offset = 0, timeout = 0 }) {
    while (pending[0]?.update_id < offset) pending.shift();
    if (!pending.length) await new Promise((r) => { wake = r; setTimeout(r, timeout * 1_000); });
    return [...pending];
  },
  sendMessage(p) {
    const m = { message_id: id++, text: p.text, buttons: buttonsOf(p) };
    shown.set(m.message_id, m);
    if (m.buttons.some((b) => b.text === "Yes")) firstYes ??= m.message_id;
    lastHeard = Date.now();
    print("Penny", m);
    return m;
  },
  editMessageText(p) {
    const m = Object.assign(shown.get(p.message_id), { text: p.text, buttons: buttonsOf(p) });
    lastHeard = Date.now();
    print("edit", m);
    return m;
  },
  editMessageReplyMarkup(p) { return Object.assign(shown.get(p.message_id), { buttons: buttonsOf(p) }); },
};

createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const run = methods[req.url.split("/").at(-1)] ?? (() => true);
  const result = await run(body ? JSON.parse(body) : {});
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ ok: true, result }));
}).listen(5299, "127.0.0.1", () => console.log("Waiting for Penny on http://localhost:5299"));

const push = (u) => { pending.push({ update_id: update++, ...u }); wake(); };
const moving = () => [...shown.values()].some((m) => /^(Sending|Still on its way):/.test(m.text));

/** Leo's phone, with Penny's own app on it. */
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

await new Promise((r) => { const ready = methods.getUpdates; methods.getUpdates = (p) => { r(); return ready(p); }; });
for (const step of script) {
  const tap = /^(old )?tap (.+)$/.exec(step), forward = /^forward (.+)$/.exec(step);
  const inApp = /^app (.+)$/.exec(step), link = /^link (leo|maya)$/.exec(step);
  console.log(inApp ? `app    Leo: ${inApp[1]}` : `Ada    ${step}`);
  lastHeard = Infinity;
  if ((inApp || link) && !cookie) await app();
  if (inApp) {
    let view = await app({ do: "text", from: "leo", text: inApp[1] });
    while (view.moving) { await new Promise((r) => setTimeout(r, 700)); view = await app(); }
    const line = view.leo.findLast((l) => l.from !== "me");
    console.log(`app    Penny: ${line.kind === "text" ? line.text : line.status}   ($${view.balance / 100} left, linked to ${JSON.stringify(view.linked)})`);
    lastHeard = Date.now();
  } else if (link) {
    const { code } = await app({ do: "link", side: link[1] });
    push({ message: { message_id: id++, date: Math.floor(Date.now() / 1_000), chat, from: me, text: `/start ${code.code.replace("-", "")}` } });
  } else if (tap) {
    const under = [...shown.values()].findLast((m) => m.buttons.some((b) => b.text === tap[2]));
    push({ callback_query: {
      id: String(update), from: me, data: tap[1] ? "yes" : under?.buttons.find((b) => b.text === tap[2]).callback_data,
      message: { message_id: tap[1] ? firstYes : under?.message_id, chat },
    } });
  } else {
    push({ message: { message_id: id++, date: Math.floor(Date.now() / 1_000), chat, from: me, text: forward?.[1] ?? step, ...(forward ? { forward_origin: { type: "user" } } : {}) } });
  }
  // the next text goes once Penny has been quiet for a moment and nothing is on its way
  const started = Date.now();
  while (Date.now() - started < 150_000 && (lastHeard === Infinity || Date.now() - lastHeard < 1_500 || moving())) await new Promise((r) => setTimeout(r, 200));
}
console.log(`Yes buttons left: ${[...shown.values()].filter((m) => m.buttons.some((b) => b.text === "Yes")).length}`);
process.exit(0);
