/* Stands in for Telegram's servers, so the bot can be tried without a token.
   It plays one person texting Penny and prints both sides. The payments are real test payments.

     node scripts/pretend-telegram.mjs
     TELEGRAM_BOT_TOKEN=1:pretend-token-pretend-token-pretend TELEGRAM_API_URL=http://localhost:5299 npm start

   A line starting with "tap" presses that button under the newest message that has it.
   "forward" passes the words on as somebody else's, and "old tap" presses the first Yes ever shown. */

import { createServer } from "node:http";

const lines = process.argv.slice(2);
const script = lines.length ? lines : [
  "/start", "send maya 20 for dinner", "actually make it 10", "old tap Yes", "forward yes", "tap Yes",
  "did maya get it", "send dad 60", "5", "yh", "how much do i have left",
];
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

await new Promise((r) => { const ready = methods.getUpdates; methods.getUpdates = (p) => { r(); return ready(p); }; });
for (const step of script) {
  const tap = /^(old )?tap (.+)$/.exec(step), forward = /^forward (.+)$/.exec(step);
  console.log(`Ada    ${step}`);
  lastHeard = Infinity;
  if (tap) {
    const under = tap[1] ? firstYes : [...shown.values()].findLast((m) => m.buttons.some((b) => b.text === tap[2]))?.message_id;
    push({ callback_query: { id: String(update), from: me, data: tap[2] === "Yes" ? "yes" : "no", message: { message_id: under, chat } } });
  } else {
    push({ message: { message_id: id++, date: Math.floor(Date.now() / 1_000), chat, from: me, text: forward?.[1] ?? step, ...(forward ? { forward_origin: { type: "user" } } : {}) } });
  }
  // the next text goes once Penny has been quiet for a moment and nothing is on its way
  const started = Date.now();
  while (Date.now() - started < 150_000 && (lastHeard === Infinity || Date.now() - lastHeard < 1_500 || moving())) await new Promise((r) => setTimeout(r, 200));
}
console.log(`Yes buttons left: ${[...shown.values()].filter((m) => m.buttons.some((b) => b.text === "Yes")).length}`);
process.exit(0);
