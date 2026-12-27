/* Real people, made-up phones, test network. Ada and Ben log in by mail and open accounts
   with passkeys and PINs of their own. Ada gets in on her computer too, and gives it a key. She adds money from a wallet outside, pays Ben, and Ben takes his out again.
   In between, somebody tries what they should not be able to, guesses at her PIN, the plug is pulled in the
   middle of a payment, and our own file is lost. In the end the ledger has the last word.
   Then the door is opened, and Eve comes in by herself, with money to practise with. They
   ask each other for money, keep the change, send pennies, and pay by a link.

   Claiming is not in here. It takes a username in another app, and there is no way around
   that, not even for us: lib/accounts/held.test.ts and lib/telegram/claim.test.ts have it.

   npm run build
   npm run people
   npm run people -- <the folder of the last run>     faster: our market is up already */

import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const PORT = 5214, HERE = `http://localhost:${PORT}`, SEED = ".pennywise-seed";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (b) => Buffer.from(b).toString("base64url"), sha = (b) => createHash("sha256").update(b).digest();
const began = Date.now(), at = () => `${((Date.now() - began) / 1_000).toFixed(0).padStart(4)} s`;
let bad = 0;
const check = (ok, what, more = "") => { if (!ok) bad++; console.log(`${at()}  ${ok ? "ok   " : "WRONG"}  ${what}${ok || more === "" ? "" : `  (${more})`}`); };

let pins = 0;
/** A phone: a passkey that never leaves it, somebody who knows their PIN, and a browser with cookies. */
class Phone {
  cookies = new Map(); view = null;
  constructor(name) {
    this.name = name;
    this.address = `${name.toLowerCase()}@example.com`;
    this.pin = `${480_215 + pins++ * 1_013}`;
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    this.key = privateKey;
    this.passkey = { credentialId: b64(sha(`${name} ${Math.random()}`)), publicKey: b64(publicKey.export({ format: "der", type: "spki" })) };
  }
  signs(challenge) {
    const client = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin: HERE, crossOrigin: false }));
    const about = Buffer.concat([sha("localhost"), Buffer.from([5]), Buffer.alloc(4)]);
    return { clientDataJSON: b64(client), authenticatorData: b64(about), signature: b64(sign("sha256", Buffer.concat([about, sha(client)]), this.key)) };
  }
  /** What the page would ask. Answers with the status too, because some of this is meant to be refused. */
  async ask(body, { query = "", invitation, claim, link } = {}) {
    for (let n = 0; ; n++) {
      try {
        const r = await fetch(`${HERE}/api/account${query}`, {
          method: body ? "POST" : "GET", headers: { cookie: [...this.cookies].map((c) => c.join("=")).join("; "), origin: HERE, "content-type": "application/json", ...(invitation ? { "x-invitation": invitation } : {}), ...(claim ? { "x-claim": claim } : {}), ...(link ? { "x-ask": link } : {}) },
          ...(body ? { body: JSON.stringify({ seen: this.view?.waiting?.id, ...body }) } : {}),
        });
        for (const c of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c); if (v) this.cookies.set(k, v); else this.cookies.delete(k); }
        const said = await r.json();
        if (r.ok && !said.guest) this.view = said;
        return { status: r.status, ...said };
      } catch (e) { if (body || n > 20) throw e; await pause(500); }
    }
  }
  /** The same, and it has to work. Where it takes the PIN they type it, and then it goes on, like on the page.
      An account does 40 things a minute. Nobody's fingers are that fast, but these people's are, so then they wait. */
  async must(body) {
    let a = await this.ask(body);
    if (a.status === 428 && a.pin === "type") { await this.types(); a = await this.ask(body); }
    for (let n = 0; a.status === 429 && n < 13; n++) { if (!n) console.log(`              ${this.name} did 40 things in a minute, and waits before the next: ${body?.do}`); await pause(5_000); a = await this.ask(body); }
    if (a.status !== 200) throw new Error(`${this.name}: ${body?.do} got ${a.status} ${a.error}`); return a;
  }
  /** Logs in by mail. There is none here, so the server prints the code. */
  async login(address = this.address) {
    const since = log.length;
    await this.must({ do: "prove", app: "email", name: address });
    for (let n = 0; n < 50; n++) { const code = /here is the code: (\d{6})/.exec(log.slice(since))?.[1]; if (code) return this.must({ do: "code", code }); await pause(100); }
    throw new Error(`${this.name} got no code`);
  }
  /** Their PIN, or a guess at it. How many tries are left says that it was wrong. */
  types(pin = this.pin) { return this.ask({ do: "pin", pin }); }
  picks(pin = this.pin) { this.pin = pin; return this.must({ do: "new pin", pin }); }
  /** Shows this browser a passkey, its own or one on another device. */
  async unlock(by = this) { return this.ask({ do: "unlock", credentialId: by.passkey.credentialId, answer: by.signs((await this.ask({ do: "open" })).question) }); }
  /** Logs in, and makes an account the way the page does: a passkey, and then the same passkey used once. */
  async join(from, coin, by = this) {
    if (!(await this.ask()).guest?.login) await this.login();
    const { question, slip } = await this.ask({ do: "question", ...this.passkey });
    return this.ask({ do: "come in", from, name: this.name, coin, ...this.passkey, slip, answer: by.signs(question) });
  }
  text(text) { return this.must({ do: "text", text }); }
  /** Fills a payment in, says yes to it however it has to be said, and waits for the end of it. */
  async pays(friend, cents, more = {}) {
    await this.must({ do: "pay", to: { person: friend }, cents, ...more });
    if (this.view.waiting.needs === "face") await this.face();
    else await this.must({ do: "yes", id: this.view.waiting.id });
    return this.until((x) => !x.moving, "a payment to land");
  }
  async until(ok, what, most = 90) {
    for (const end = Date.now() + most * 1_000; Date.now() < end; await pause(700)) { const v = await this.ask(undefined, { query: "?watch" }); if (v.status === 200 && !v.guest && ok(v)) return v; }
    throw new Error(`${this.name} waited ${most} s for ${what}`);
  }
  async face(by = this) {
    const { id } = this.view.waiting, { face } = await this.must({ do: "face ask", id });
    return this.ask({ do: "face send", id, answers: face.challenges.map((c) => by.signs(c)) });
  }
  get last() { return this.view.lines.findLast((l) => l.kind === "text")?.text; }
}

/** A wallet somewhere else, with test money bought on the test market. */
async function walletWith(dollars) {
  // practice euros are our own, so which ones they are follows from the secret
  process.env.PENNYWISE_DATA = home;
  const { net } = await import("../lib/pay/network.ts");
  const horizon = new Horizon.Server("https://horizon-testnet.stellar.org"), key = Keypair.random();
  const [usd, euro] = [net.dollar, net.euro].map((c) => new Asset(c.code, c.issuer));
  for (let n = 0; ; n++) { const r = await fetch(`https://friendbot.stellar.org/?addr=${key.publicKey()}`); if (r.ok) break; if (n > 5) throw new Error("no test coins"); await pause(3_000); }
  const does = async (...ops) => {
    const tx = new TransactionBuilder(await horizon.loadAccount(key.publicKey()), { fee: `${100 * BASE_FEE}`, networkPassphrase: Networks.TESTNET }).setTimeout(60);
    ops.forEach((o) => tx.addOperation(o));
    const built = tx.build(); built.sign(key);
    return horizon.submitTransaction(built);
  };
  await does(Operation.changeTrust({ asset: usd }), Operation.changeTrust({ asset: euro }),
    Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "9000", destination: key.publicKey(), destAsset: usd, destAmount: `${dollars}` }));
  return {
    address: key.publicKey(),
    pay: (to, amount) => does(Operation.payment({ destination: to, asset: usd, amount: `${amount}` })),
    give: (to, amount) => does(Operation.payment({ destination: to, asset: Asset.native(), amount: `${amount}` })),
    has: async (code) => Number((await horizon.loadAccount(key.publicKey())).balances.find((b) => b.asset_code === code)?.balance ?? 0),
  };
}

/** A server of our own, to be stopped and started at will: its own port, a new folder, and a secret nobody else has. */
const home = mkdtempSync(join(tmpdir(), "pennywise-people-"));
if (process.argv[2]) copyFileSync(join(process.argv[2], SEED), join(home, SEED));
let log = "", all = "", server;
process.on("exit", () => server?.kill("SIGKILL"));
async function start(more = {}) {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", `${PORT}`], {
    env: { ...process.env, PENNYWISE_DATA: home, PENNYWISE_SEED: "", TELEGRAM_BOT_TOKEN: "", SENDBLUE_API_KEY: "", ...more }, stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (d) => { log += d; all += d; });
  server.stderr.on("data", (d) => { log += d; all += d; process.stdout.write(`server        ${d}`); });
  for (const end = Date.now() + 40_000; !(await fetch(`${HERE}/api/health`).catch(() => null))?.ok; await pause(200)) if (Date.now() > end) throw new Error("it did not start");
}
/** The plug, not a goodbye. */
const stop = () => new Promise((r) => { server.once("exit", r); server.kill("SIGKILL"); });
const open = async () => { for (const end = Date.now() + 170_000; !log.includes("pocketpenny: open, with"); await pause(300)) if (Date.now() > end) throw new Error(`not open: ${log.slice(-400)}`); };

/** The ledger's word against ours, for every account. How many are wrong. */
async function compare() {
  const { DatabaseSync } = await import("node:sqlite");
  const [{ balanceOf }, { net }, { sharesOf }] = await Promise.all([import("../lib/pay/stellar.ts"), import("../lib/pay/network.ts"), import("../lib/pay/savings.ts")]);
  const db = new DatabaseSync(join(home, "pennywise.db"));
  let wrong = 0;
  for (const row of db.prepare("SELECT value FROM kept WHERE kind = 'account'").all()) {
    const { me, wallet, account } = JSON.parse(row.value), cents = async (coin) => Math.floor(Number(await balanceOf(coin.contract, wallet.account)) / 100_000);
    const [holds, euros] = [await cents(net.dollar), await cents(net.euro)];
    // what waits for somebody is still in there
    const waits = account.held.reduce((sum, h) => sum + h.cents, 0) + (account.jar ?? 0);
    // what is lent out left the account. The pool says how much that is
    const lent = me.saves?.lent, shares = lent ? await sharesOf(wallet.account) : 0n;
    if (`${shares}` !== (lent?.shares ?? "0")) { wrong++; console.log(`WRONG: ${me.name} has ${shares} shares of the pool, and our file says ${lent?.shares ?? 0}`); }
    // each payment lands rounded down to a cent, so the ledger may be a cent ahead for each. Never behind
    const right = [holds - account.balance - waits, euros - account.euros].every((ahead) => ahead >= 0 && ahead <= account.got.length);
    if (!right) wrong++;
    console.log(`${right ? "Right" : "WRONG"}: ${me.name} has $${account.balance / 100}${waits ? `, $${waits / 100} set aside or saved,` : ""} and €${account.euros / 100} says our file, $${holds / 100} and €${euros / 100} says the ledger. ${account.sent.length} sent, ${account.got.length} got.`);
  }
  db.close();
  return wrong;
}

/** What somebody could do who has stolen our secret: the ledger's own limit, and whether it stops our key at this much. Only asked, never sent. */
async function ourKey(from, to, cents) {
  const [house, { limitOf }, net, { channels, helper }] = await Promise.all(["house", "send", "stellar", "channels"].map((f) => import(`../lib/pay/${f}.ts`)));
  const [a, b] = [from, to].map((p) => house.addressFor(house.saltFor(p.passkey.credentialId)));
  const draft = await net.askFor(net.sendDollars(a, b, net.units(cents), net.HELPER_RULE), `stolen ${Math.random()}`);
  const codes = await net.prepare({ entry: draft.signedBy(helper, await helper.sign(draft.digest)), until: draft.until }, channels[0]).then(() => [], (e) => e.codes ?? [e.message]);
  return { limit: await limitOf({ account: a }), refused: codes.includes(net.REASON.overLimit), codes };
}

const ada = new Phone("Ada"), ben = new Phone("Ben"), eve = new Phone("Eve");
let outside;
try {
  // only with an invitation, like with real money
  await start({ PENNYWISE_OPEN: "no" });
  await open();
  // only now: before we open, nobody has made the euros it wants to hold
  const wallet = walletWith(70);
  wallet.catch(() => {}); // it is waited for further down
  check(true, "our own contracts went up, and we opened");
  await pause(500);
  const first = /from=([\w-]+)/.exec(log)[1];

  const { question, slip } = await eve.ask({ do: "question", ...eve.passkey });
  check((await eve.ask({ do: "come in", from: first, name: "Eve", coin: "USD", ...eve.passkey, slip, answer: eve.signs(question) })).status === 422, "a passkey alone opens no account: they log in first");
  check((await eve.join("a guess", "USD")).status === 422, "nobody gets in with a made-up invitation");
  check((await ada.join(first, "USD", eve)).status !== 200, "nobody gets in with a passkey they cannot use");
  if ((await ada.join(first, "USD")).status !== 200) throw new Error("Ada could not get in");
  check((await eve.join(first, "USD")).status === 422, "the first invitation works once");
  const { invite } = await ada.must({ do: "invite", name: "Ben" });
  check((await ben.ask(undefined, { invitation: invite.code })).guest?.from === "Ada", "Ben's page says who asked him");
  if ((await ben.join(invite.code, "EUR")).status !== 200) throw new Error("Ben could not get in");
  await Promise.all([ada, ben].map((p) => p.until((v) => v.me.ready, "an account")));
  check(true, "two accounts are open, each owned by a passkey only");
  check((await Promise.all(["111111", "123456", "121212", "123123", "4802"].map((pin) => ada.ask({ do: "new pin", pin })))).every((x) => x.status === 422) && !ada.view.me.pin, "a PIN that everybody guesses first is none");
  await Promise.all([ada, ben].map((p) => p.picks()));
  check(ada.view.me.pin === "on" && !JSON.stringify(ada.view).includes(ada.pin), "each has a PIN, and the page never hears it back");

  // her computer has none of it: not the cookie, and not the passkey
  const desk = new Phone("Ada's computer");
  await desk.login(ada.address);
  check(desk.view?.me.name === "Ada" && !desk.view.unlocked, "the same login opens Ada's account on her computer, for looking only");
  const everyday = await Promise.all([{ do: "text", text: "send ben $1" }, { do: "pay", to: { app: "x", name: "made_up_leo" }, cents: 100 }].map((b) => desk.ask(b)));
  check(everyday.every((x) => x.status === 428 && x.error === "pin" && x.pin === "type" && !x.keys), "to pay from there takes her PIN", JSON.stringify(everyday));
  desk.pin = ada.pin;
  check((await desk.types()).status === 200 && (await desk.ask({ do: "text", text: "how much do i have" })).status === 200 && !desk.view.unlocked, "which works there too, without her key");
  const big = [{ do: "limit", cents: 5_000 }, { do: "take out", cents: 1, coin: "USD", to: "G" }, { do: "add key", ...desk.passkey }, { do: "sign out", everywhere: true }, { do: "new pin", pin: "902745" }, { do: "posts", on: true }, { do: "link" }], shut = await Promise.all(big.map((b) => desk.ask(b)));
  check(shut.every((x) => x.status === 428 && x.error === "key" && x.keys?.[0] === ada.passkey.credentialId), "whatever is bigger, or lets something in, asks for her key first, PIN or not", shut.map((x) => x.status).join(" "));
  check((await desk.unlock(eve)).status !== 200 && !desk.view.unlocked, "and somebody else's key is not it");
  check((await desk.unlock(ada)).status === 200 && desk.view.unlocked, "hers is");
  const more = await desk.must({ do: "add key", ...desk.passkey });
  check((await desk.ask({ do: "add key", ...desk.passkey, answer: eve.signs(more.prove) })).status !== 200 && desk.view.me.keys.length === 1, "nobody else puts a key on her account");
  await desk.must({ do: "add key", ...desk.passkey, answer: ada.signs((await desk.must({ do: "add key", ...desk.passkey })).prove) });
  check(desk.view.me.keys.length === 2, "with her phone's key, her computer gets one of its own, on the ledger");
  await desk.must({ do: "sign out" });
  await desk.must({ do: "sign in", credentialId: desk.passkey.credentialId, answer: desk.signs((await desk.ask({ do: "question" })).question) });
  check(desk.view.unlocked && desk.view.me.name === "Ada", "and that opens her account by itself");

  const door = (await ada.must({ do: "add" })).add.address;
  outside = await wallet;
  await outside.pay(door, 50);
  const v = await ada.until((x) => x.balance > 0, "her money");
  check(v.balance === 5_000 && v.lines.filter((l) => l.outside).length === 1, "$50 from outside is hers, and told once", v.balance);

  await ada.text("send ben $10 for dinner");
  check(/^1,000 pennies \(\$10\) to Ben for dinner\. They get €\d/.test(ada.last), ada.last);
  await ada.text("yes");
  check(ada.view.waiting?.needs === "face" && !ada.view.moving, "euros take more than a yes");
  await ada.face();
  await ada.until((x) => !x.moving, "the payment");
  const got = await ben.until((x) => x.me.euros > 0, "his euros", 20);
  check(ada.view.balance === 4_000 && got.lines.at(-1).name === "Ada", `Ben got €${got.me.euros / 100} from Ada`, ada.view.balance);
  await ben.must({ do: "coin", coin: "USD" });
  // a new phone: her login and her PIN, and no key of hers anywhere near
  const fresh = new Phone("Ada's new phone"), work = "ada.work@example.com";
  await ada.login(work);
  await fresh.login(work);
  await fresh.ask({ do: "text", text: "send ben $10" });
  check(!fresh.view.waiting && (await fresh.types("480216")).left === 4, "her new phone reads nothing back before her PIN, and a wrong one says how many are left");
  check((await fresh.types(ada.pin)).left == null, "her PIN is right on it");
  await fresh.text("send ben $10");
  check((await fresh.ask({ do: "yes", id: fresh.view.waiting.id })).status === 200, "he asked for dollars from now on, and for those a yes is enough");
  await fresh.until((x) => !x.moving, "the payment");
  await ben.until((x) => x.balance === 1_000, "his dollars", 20);
  await ada.ask();
  check(ada.view.balance === 3_000, "Ben has $10 from a phone that never saw her key", ada.view.balance);
  await fresh.must({ do: "sign out" });
  await ben.text("send ada $1");
  check(!ben.view.waiting && /picked that name/.test(ben.last), "Ben never said who Ada is to him, so her name takes no payments");
  await ben.must({ do: "call", id: ben.view.me.people[0].id, name: "Ada" });
  await ben.text("send ada $1");
  check(!ben.view.me.people[0].given && !/picked that name/.test(ben.last), "now he has, and it does");

  const less = await ada.must({ do: "limit", cents: 1_500 });
  check((await ada.ask({ do: "limit", cents: 1_500, answer: eve.signs(less.prove) })).status !== 200 && ada.view.dailyLimit === 5_000, "nobody else changes her limit");
  const { prove } = await ada.must({ do: "limit", cents: 1_500 });
  await ada.must({ do: "limit", cents: 1_500, answer: ada.signs(prove) });
  const said = await ourKey(ada, ben, 1_600);
  check(ada.view.dailyLimit === 1_500 && said.limit === 1_500 && said.refused, "with her own it is $15 a day, on the ledger too: our key cannot send $16 for her, whatever our server says", JSON.stringify(said));
  const again15 = await desk.must({ do: "limit", cents: 1_400 });
  check((await desk.ask({ do: "limit", cents: 1_400, answer: ada.signs(again15.prove) })).status !== 200, "what the computer asks its own key, the phone's does not answer");
  await desk.must({ do: "limit", cents: 1_400, answer: desk.signs((await desk.must({ do: "limit", cents: 1_400 })).prove) });
  check((await ourKey(ada, ben, 1_401)).limit === 1_400, "her computer's key changes her limit too, on the ledger");
  await ada.must({ do: "limit", cents: 1_500, answer: ada.signs((await ada.must({ do: "limit", cents: 1_500 })).prove) });
  await ada.text("send ben $8");
  await ada.text("yes");
  check(ada.view.waiting?.needs === "face" && !ada.view.moving, "above her limit, yes is not enough");
  await ada.face(eve);
  await ada.until((x) => !x.moving, "a refusal");
  check(ada.view.balance === 3_000, `with somebody else's face nothing moves: "${ada.last}"`, ada.view.balance);
  if (!ada.view.waiting) await ada.text("send ben $8");
  // from her computer this time, where only the second key is
  await desk.ask();
  check((await desk.face()).status === 200, "it waits on her computer too, and she says yes there");
  await ada.until((x) => !x.moving && x.balance === 2_200, "the payment by face");
  check(true, "with a key of hers it goes");

  const has = got.me.euros;
  check((await ben.ask({ do: "take out", cents: 500, coin: "EUR", to: door.replace(/^G/, "C") })).status === 422, "money cannot be sent to a wrong address");
  await ben.must({ do: "take out", cents: 500, coin: "EUR", to: outside.address });
  await ben.text("yes");
  await pause(1_000);
  check((await outside.has("EURC")) === 0 && !ben.view.moving, `taking out needs a face: "${ben.last}"`);
  await ben.face();
  await ben.until((x) => !x.moving && x.me.euros === has - 500, "his money going out");
  check((await outside.has("EURC")) === 5, "€5 are in Ben's own wallet");

  // somebody has Ada's mail, and nothing else of hers
  const thief = new Phone("Thief");
  await thief.login(ada.address);
  await thief.must({ do: "lost" });
  const flood = await Promise.all(Array.from({ length: 60 }, () => thief.ask({ do: "lost" })));
  check(flood.filter((x) => x.status === 429).length >= 40, "whoever only has her login cannot keep us busy");
  const { news } = await (await fetch(`${HERE}/api/push?news`, { headers: { cookie: [...thief.cookies].map((c) => c.join("=")).join("; "), "x-pennywise": "news" } })).json();
  check(Array.isArray(news), "they may ask for the news");
  check((await ada.ask({ do: "not lost" })).status === 200 && !ada.view.me.lost, "Ada stops it all the same");
  // they do not know her PIN, so they guess
  await ada.text("send ben $3");
  const tries = [await thief.types("902746"), await thief.types("135791")];
  check(tries.map((x) => x.left).join() === "4,3" && (await thief.ask({ do: "yes", id: ada.view.waiting.id })).status === 428, "two guesses at her PIN, and her payment does not go for them", JSON.stringify(tries.map((x) => x.left)));
  await ada.types();
  check((await thief.types("246813")).left === 2, "Ada typing the right one gives them no new guesses");
  await pause(500);

  let answered = "nothing yet";
  ada.text("yes").then(() => { answered = "fine"; }, (e) => { answered = e.message; });
  // on its way, and not there yet
  await ada.until((x) => x.moving, "her payment to be on its way").catch((e) => { throw new Error(`${e.message}. The answer was: ${answered}`); });
  await stop();
  log = "";
  // three days later, had she not
  const { DatabaseSync } = await import("node:sqlite"), db = new DatabaseSync(join(home, "pennywise.db"));
  for (const { id, value } of db.prepare("SELECT id, value FROM kept WHERE kind = 'account'").all()) {
    const kept = JSON.parse(value);
    if (kept.me.name === "Ada") db.prepare("UPDATE kept SET value = ? WHERE kind = 'account' AND id = ?").run(JSON.stringify({ ...kept, me: { ...kept.me, lost: { until: 1 } } }), id);
  }
  db.close();
  // open to anybody, and to a username in an app. The keys are made up, so nobody could sign in there
  await start({ X_CLIENT_ID: "made up", X_CLIENT_SECRET: "made up" });
  await ada.until((x) => !x.moving && x.balance === 1_900, "the payment the stop cut in two", 120);
  check(true, "the plug was pulled in the middle of a payment, and it went out once");

  check((await thief.types("864209")).left === 1, "a restart gives them no new guesses either");
  const [last5, over] = [await thief.types("975312"), await thief.types(ada.pin)];
  await ada.ask();
  check(last5.left === 0 && over.left === 0 && ada.view.me.pin === "off" && /PIN is off/.test(ada.last), "after five it is off, and Ada hears it. Now not even the right one works", ada.last);

  check((await thief.ask({ do: "text", text: "how much do i have" })).status === 200, "with her key lost for three days, a login is enough for a yes");
  const more3 = [{ do: "pay", to: { person: thief.view.me.people[0].id }, cents: 5, every: "month" }, { do: "take off", app: "email", name: ada.address }, { do: "sign out", everywhere: true }, { do: "limit", cents: 5_000 }, { do: "take out", cents: 1, coin: "USD", to: "G" },
    { do: "posts", on: true }, { do: "posts up to", cents: 5_000 }, { do: "coin", coin: "EUR" }, { do: "prove", app: "email", name: thief.address }, { do: "code", code: "000000" }, { do: "link" }, { do: "unlink" }, { do: "take on" }, { do: "open" }, { do: "new pin", pin: "902745" }, { do: "add key", ...thief.passkey }, { do: "invite", name: "Me" }];
  const kept = await Promise.all(more3.map((b) => thief.ask(b)));
  check(kept.every((x) => x.status === 428), "and for nothing else", kept.map((x, i) => `${more3[i].do} ${x.status}`).join(", "));
  const bell = await fetch(`${HERE}/api/push`, { method: "POST", headers: { cookie: [...thief.cookies].map((c) => c.join("=")).join("; "), origin: HERE, "content-type": "application/json" }, body: JSON.stringify({ do: "on", endpoint: "https://fcm.googleapis.com/x" }) });
  check(bell.status === 403, "nor to take her place where the news goes", bell.status);
  await ada.must({ do: "pay", to: { person: ada.view.me.people.find((p) => p.name === "Ben").id }, cents: 5, every: "month" });
  const typed = await thief.ask({ do: "text", text: "yes" }), pressed = await thief.ask({ do: "yes", id: ada.view.waiting.id });
  check(typed.status === 428 && pressed.status === 428, "nor to say yes to one that would repeat", `${typed.status} ${pressed.status}`);
  await ada.must({ do: "no", id: ada.view.waiting.id });

  await ada.must({ do: "sign out" });
  check(!!(await ada.ask()).guest, "signed out");
  const q = (await ada.ask({ do: "question" })).question;
  check((await eve.ask({ do: "sign in", credentialId: ada.passkey.credentialId, answer: eve.signs(q) })).status !== 200, "nobody signs in as Ada without her passkey");
  await ada.must({ do: "sign in", credentialId: ada.passkey.credentialId, answer: ada.signs(q) });
  check(ada.view.balance === 1_900, "Ada does");
  check(!ada.view.me.lost && (await thief.ask({ do: "text", text: "hello" })).status === 428, "and with her key shown again, a login is only for looking");
  check((await thief.ask({ do: "swap", cents: 1 })).status === 428, "and swaps nothing of hers");
  await ada.text("tip ben");
  check(/^Your usual\. 10 pennies to Ben\b/.test(ada.last), `a tip needs no amount: ${ada.last}`);
  await ada.text("send ben 25");
  check(/^25 pennies to Ben\b/.test(ada.last), `a plain number is pennies: ${ada.last}`);
  await ada.must({ do: "usual", cents: 40 });
  await ada.text("tip ben");
  check(/^Your usual\. 40 pennies to Ben\b/.test(ada.last) && ada.view.me.usual === 40, `and it is the one she picked: ${ada.last}`);
  await ada.text("send ben $1");
  const { id: waits } = ada.view.waiting, shutPin = [await ada.ask({ do: "yes", id: waits }), await thief.ask({ do: "yes", id: waits })];
  check(shutPin[0].pin === "pick" && shutPin[1].error === "key" && shutPin[1].pin === "off", "with her PIN off nothing goes on a yes: she picks another, and they would need her key for it", JSON.stringify(shutPin.map((x) => [x.error, x.pin])));
  await Promise.all(Array.from({ length: 30 }, () => thief.types("902745")));
  await ada.picks("730418");
  check(ada.view.me.pin === "on" && (await thief.ask({ do: "yes", id: waits })).status === 428 && (await ada.ask({ do: "no", id: waits })).status === 200, "however much they try meanwhile, hers is on again");
  await ada.must({ do: "sign out", everywhere: true });
  check(!!(await thief.ask()).guest && (await ada.ask()).me?.name === "Ada", "she throws everybody else out, and stays");

  // until then somebody new is told that we are just waking up
  await open();
  if ((await eve.join()).status !== 200) throw new Error("Eve could not get in, and it is open");
  await eve.until((x) => x.me.ready, "an account");
  check(true, "now that it is open, Eve comes in without an invitation");
  await eve.must({ do: "practice money" });
  check((await eve.ask({ do: "practice money" })).status === 422, "practice money comes once");
  await eve.until((x) => x.balance === 2_000, "her practice money", 180);
  check(true, "$20 to practise with is hers, on the ledger");

  const leo = { app: "x", name: "made_up_leo" }, aside = async (cents) => {
    await eve.must({ do: "pay", to: leo, cents, note: "lunch" });
    await eve.must({ do: "yes", id: eve.view.waiting.id });
    return eve.view.held[0];
  };
  // she made her card before there were PINs, so to say
  await eve.must({ do: "pay", to: leo, cents: 500, note: "lunch" });
  check((await eve.ask({ do: "yes", id: eve.view.waiting.id })).pin === "pick" && !eve.view.held.length, "without a PIN her first payment waits until she picks one");
  await eve.picks();
  const held = await aside(500);
  check(eve.view.balance === 1_500 && held.cents === 500 && !eve.view.moving, "$5 for somebody who is not here is set aside, and goes nowhere", eve.view.balance);
  const link = await new Phone("Leo").ask(undefined, { claim: held.code });
  check(link.guest.claim?.state === "waiting" && link.guest.claim.from === "Eve" && !link.guest.proved.length && !link.guest.login, "the link says who it is from, and opens nothing");
  await eve.must({ do: "call back", id: held.id });
  check(eve.view.balance === 2_000 && !eve.view.held.length, "called back, it is hers again", eve.view.balance);
  await aside(700);
  await pause(12_000);
  await eve.ask(undefined, { query: "?watch" });
  await pause(6_000);
  await eve.ask(undefined, { query: "?watch" });
  await pause(2_000);
  await eve.ask();
  check(eve.view.balance === 1_300 && eve.view.lines.filter((l) => l.outside).length === 1, "what is set aside is never told as money that came in", eve.view.balance);

  const toBen = ada.view.me.people.find((p) => p.name === "Ben").id, [toAda] = ben.view.me.people;
  await ben.must({ do: "ask", of: [{ person: toAda.id, cents: 200 }], note: "popcorn" });
  await ada.ask();
  const [wants] = ada.view.asks;
  check(wants?.name === "Ben" && wants.cents === 200 && wants.note === "popcorn", "Ben asks for $2, and Ada sees who, how much and what for", JSON.stringify(ada.view.asks));
  await ada.pays(toBen, 200, { ask: wants.id });
  await ben.ask();
  check(!ada.view.asks.length && !ben.view.asking.length && ada.view.balance === 1_700, "she pays it, and nobody is asked any more", ada.view.balance);

  await ada.must({ do: "goal", name: "Shoes", thing: "gift", target: 5_000 });
  const [shoes] = ada.view.savings.goals;
  await ada.must({ do: "round up", on: true, goal: shoes.id });
  await ada.pays(toBen, 160);
  check(ada.view.balance === 1_500 && ada.view.savings.cents === 40 && ada.view.savings.goals[0].cents === 40, "she keeps the change: $1.60 goes, and 40 pennies are saved for shoes", `${ada.view.balance} ${ada.view.savings.cents}`);
  await ada.must({ do: "round up", on: false });
  check((await ada.ask({ do: "pay", to: { person: toBen }, cents: 1_540 })).status === 422, "what is saved cannot be spent");

  await ada.must({ do: "save", cents: 500 });
  const lends = async (by, answers = by) => { const { prove } = await by.must({ do: "earn" }); return by.ask({ do: "earn", answer: answers.signs(prove) }); };
  check((await lends(ada, eve)).status === 422 && ada.view.savings.earning === 0 && ada.view.savings.waiting === 540, "nobody else's passkey lends her savings out", JSON.stringify(ada.view.savings));
  await lends(ada);
  check(ada.view.savings.earning === 540 && ada.view.savings.waiting === 0 && ada.view.balance === 1_000 && ada.view.savings.rate > 0, `her own does, and it earns ${ada.view.savings.rate / 100}% a year`, JSON.stringify(ada.view.savings));
  await ada.until((v) => v.savings.made > 0, "a first bit of interest", 150);
  check(ada.view.savings.made > 0 && ada.view.balance === 1_000, "a moment later it has made something, and none of it was taken for money that came in", ada.view.savings.made);
  const back = { do: "unsave", cents: 500 }, asked = await ada.must(back);
  await ada.must({ ...back, answer: ada.signs(asked.prove) });
  check(ada.view.balance === 1_500 && ada.view.savings.cents === 40 && ada.view.savings.goals[0].cents === 40, "$5 comes back, and the shoes keep what is theirs", `${ada.view.balance} ${JSON.stringify(ada.view.savings)}`);

  await ada.pays(toBen, 5, { every: "month" });
  const [monthly] = ada.view.repeats;
  check(ada.view.balance === 1_495 && monthly?.cents === 5 && monthly.next > Date.now() + 27 * 86_400_000, "5 pennies go now, and again in a month", JSON.stringify(ada.view.repeats));
  await ada.must({ do: "stop repeating", id: monthly.id });
  check(!ada.view.repeats.length, "until she stops it");

  const { made } = await eve.must({ do: "my link" });
  check((await new Phone("Leo").ask(undefined, { link: made })).guest.asked?.from === "Eve", "Eve's own link says it is hers, to somebody who has no account");
  await ada.ask({ do: "meet" }, { link: made });
  const met = ada.view.me.people.find((p) => p.name === "Eve");
  check(met?.given === true, "opening it is how Ada gets to know her, under the name she gave herself");
  await ada.must({ do: "call", id: met.id, name: "Eve" });
  await ada.pays(met.id, 1);
  await eve.until((x) => x.balance === 1_301, "a penny", 60);
  check(ada.view.balance === 1_494, "and one penny gets there", ada.view.balance);

  const had = ada.view.balance;
  await outside.give(door, 10);
  const { swap } = await ada.until((x) => x.swap, "what lies at her door", 60);
  check(swap.much === "10" && swap.cents > 0 && ada.view.balance === had, `10 XLM came in, worth $${swap.cents / 100}, and is not hers to spend yet`, JSON.stringify(swap));
  check((await ada.ask({ do: "swap", cents: swap.cents * 2 })).status === 422, "it is never swapped for less than what she saw");
  await ada.ask();
  const worth = ada.view.swap.cents;
  await ada.must({ do: "swap", cents: worth });
  await ada.until((x) => x.balance > had, "her swapped dollars");
  check(Math.abs(ada.view.balance - had - worth) <= worth * 0.02 && !ada.view.swap, "one press, and it is dollars", `${worth} ${ada.view.balance - had}`);
  const hers = ada.view.balance, lentOut = ada.view.savings.cents;

  await stop();
  check(!(await compare()), "we and the ledger agree on everybody's money");
  const file = [".db", ".db-wal"].map((end) => { try { return readFileSync(join(home, `pennywise${end}`), "latin1"); } catch { return ""; } }).join(""), pinsTyped = [ada.pin, desk.pin, ben.pin, eve.pin, "902746", "135791"];
  check(file.length > 1_000 && !pinsTyped.some((pin) => { const it = new RegExp(`(?<!\\d)${pin}(?!\\d)`); return it.test(file) || it.test(all); }), "no PIN is in our file or in what the server says, right or wrong");

  // our file is gone, and only the secret is left
  const bare = mkdtempSync(join(tmpdir(), "pennywise-bare-"));
  copyFileSync(join(home, SEED), join(bare, SEED));
  log = "";
  await start({ PENNYWISE_DATA: bare });
  await open();
  const again = (await ada.ask({ do: "question" })).question;
  await ada.must({ do: "sign in", credentialId: ada.passkey.credentialId, answer: ada.signs(again) });
  await ada.must({ do: "name", name: "Ada" });
  await ada.until((x) => x.balance === hers, "her balance, from the ledger");
  await ada.until((x) => x.savings.earning === lentOut, "what she lent out, from the pool. The goal it was for was only a line in our file");
  check(!ada.view.me.pin, "her PIN was only in our file, so she picks a new one");
  check(ada.view.dailyLimit === 1_500, "our file was lost, and Ada's passkey found her money and her limit again", ada.view.dailyLimit);
} catch (e) {
  bad++;
  console.log(`${at()}  BROKE  ${e.message}`);
}
await stop();
console.log(bad ? `\n${bad} wrong. The end of what the server said:\n${log.slice(-1_500)}` : `\nAll of it held. The folder: ${home}`);
process.exit(bad ? 1 : 0);
