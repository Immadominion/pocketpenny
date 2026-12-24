/* Pulls the plug on Penny in the middle of a payment, many times over, and checks
   what she says against the public ledger. It starts its own server, on its own
   port and with its own file. The payments are real test payments.

     npm run build
     npm run kill                     a kill at each of these moments after the yes
     npm run kill -- 200 1500 4000    your own, in milliseconds

   Stop your own Penny first: they share the test accounts. The folder it used is
   left behind, and its name is printed at the end. */

import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { net } from "../lib/pay/network.ts";
import { balanceOf } from "../lib/pay/stellar.ts";

const PORT = 5213, SITE = `http://127.0.0.1:${PORT}`, HORIZON = "https://horizon-testnet.stellar.org";
const asked = process.argv.slice(2).map(Number);
const moments = asked.length ? asked : [50, 700, 1_300, 2_000, 2_700, 3_500, 4_500, 6_000];
const home = mkdtempSync(join(tmpdir(), "penny-kill-"));
if (existsSync(".penny-seed")) copyFileSync(".penny-seed", join(home, ".penny-seed"));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

let server, log = "";
async function start() {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", `${PORT}`], {
    env: { ...process.env, PENNY_DATA: home, TELEGRAM_BOT_TOKEN: "" }, stdio: ["ignore", "pipe", "pipe"],
  });
  for (const out of [server.stdout, server.stderr]) out.on("data", (d) => { log += d; });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${SITE}/api/health`).then((r) => r.ok, () => false)) return;
    await pause(200);
  }
  throw new Error(`the server did not start:\n${log}`);
}
const kill = () => new Promise((r) => { server.once("exit", r); server.kill("SIGKILL"); });

let cookie = "";
async function penny(body) {
  const res = await fetch(`${SITE}/api/penny`, {
    method: body ? "POST" : "GET", headers: { cookie, origin: SITE, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  if (!res.ok) throw new Error(`penny said ${res.status}`);
  return res.json();
}

/** How far the payment had got, from the file the dead server left. */
function stage() {
  const db = new DatabaseSync(join(home, "penny.db"));
  const rows = (kind) => db.prepare("SELECT id, value FROM kept WHERE kind = ?").all(kind).map((r) => [r.id, JSON.parse(r.value)]);
  const chat = rows("chat").find(([id]) => cookie.endsWith(id))?.[1];
  const pay = rows("payment").find(([id]) => id.startsWith(`${chat?.ref}.`))?.[1];
  db.close();
  return !pay ? "nothing signed" : pay.end ? "over" : pay.sealed ? "sent, or just about to be" : "signed, not sent";
}
function accountOf() {
  const db = new DatabaseSync(join(home, "penny.db"));
  const chat = JSON.parse(db.prepare("SELECT value FROM kept WHERE kind = 'chat' AND id = ?").get(cookie.split("=")[1]).value);
  db.close();
  return chat.visitor?.account;
}

const results = [];
try {
  await start();
  await penny();
  console.log("Getting accounts ready.");
  await pause(45_000);
  for (const [i, ms] of moments.entries()) {
    cookie = "";
    await penny();
    const { waiting } = await penny({ do: "text", from: "leo", text: i % 2 ? "send maya 10 for dinner" : "send dad 5" });
    await penny({ do: "yes", id: waiting.id });
    const yes = Date.now();
    await pause(ms);
    await kill();
    const at = stage();
    await start();
    let v;
    do { await pause(1_000); v = await penny(); } while (v.moving && Date.now() - yes < 240_000);
    const line = v.leo.find((l) => l.kind === "money");
    const said = v.leo.filter((l) => l.kind === "text" && l.from === "penny").map((l) => l.text);
    results.push({ cookie, status: line.status, receipt: line.receipt?.split("/").at(-1), balance: v.balance, cost: line.cents });
    console.log(`Killed ${ms} ms after the yes (${at}). ${line.status}, ${Math.round((Date.now() - yes) / 1_000)} s after the yes. ${line.receipt ?? ""}\n   Penny: ${said.at(-1)}`);
  }
} finally { await kill().catch(() => {}); }

/** This machine's connection drops now and then, and that must not cost us the count. */
async function patiently(ask) {
  for (let i = 1; ; i++) {
    try { return await ask(); }
    catch (e) { if (i === 8) throw e; await pause(1_000 * i); }
  }
}
// the ledger's word against Penny's
let wrong = 0;
for (const r of results) {
  cookie = r.cookie;
  const holds = Number(await patiently(() => balanceOf(net.dollar.contract, accountOf()))) / 100_000;
  const there = r.receipt ? (await patiently(async () => (await fetch(`${HORIZON}/transactions/${r.receipt}`)).json())).successful : r.status === "failed";
  const right = there && holds === r.balance && holds === 10_000 - (r.status === "landed" ? r.cost : 0);
  if (!right) wrong++;
  console.log(`${right ? "Right" : "WRONG"}: $100 at the start, $${r.status === "landed" ? r.cost / 100 : 0} paid, and the ledger says $${holds / 100} is left.`);
}
console.log(`${results.length} kills, ${results.filter((r) => r.status === "landed").length} landed, ${wrong} wrong. Its folder: ${home}`);
process.exit(wrong ? 1 : 0);
