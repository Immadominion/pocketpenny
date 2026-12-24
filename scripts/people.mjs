/* Real people, made-up phones, test network. Ada and Ben open accounts with passkeys of
   their own, Ada adds money from a wallet outside, pays Ben, and Ben takes his out again.
   In between, somebody tries what they should not be able to, the plug is pulled in the
   middle of a payment, and Penny's list is lost. In the end the ledger has the last word.

   NEXT_PUBLIC_PENNY_MONEY=practice npm run build
   npm run people
   npm run people -- <the folder of the last run>     faster: her contracts are up already */

import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { ownPenny, pause } from "./own-penny.mjs";

process.env.NEXT_PUBLIC_PENNY_MONEY = "practice";
const PORT = 5214, HERE = `http://localhost:${PORT}`;
const b64 = (b) => Buffer.from(b).toString("base64url"), sha = (b) => createHash("sha256").update(b).digest();
const began = Date.now(), at = () => `${((Date.now() - began) / 1_000).toFixed(0).padStart(4)} s`;
let bad = 0;
const check = (ok, what, more = "") => { if (!ok) bad++; console.log(`${at()}  ${ok ? "ok   " : "WRONG"}  ${what}${ok || more === "" ? "" : `  (${more})`}`); };

/** A phone: a passkey that never leaves it, and a browser with a cookie. */
class Phone {
  cookie = ""; view = null;
  constructor(name) {
    this.name = name;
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
  async ask(body, { query = "", invitation } = {}) {
    for (let n = 0; ; n++) {
      try {
        const r = await fetch(`${HERE}/api/penny${query}`, {
          method: body ? "POST" : "GET", headers: { cookie: this.cookie, origin: HERE, "content-type": "application/json", ...(invitation ? { "x-penny-invitation": invitation } : {}) },
          ...(body ? { body: JSON.stringify({ seen: this.view?.waiting?.id, ...body }) } : {}),
        });
        this.cookie = r.headers.get("set-cookie")?.split(";")[0] ?? this.cookie;
        const said = await r.json();
        if (r.ok && !said.guest) this.view = said;
        return { status: r.status, ...said };
      } catch (e) { if (body || n > 20) throw e; await pause(500); }
    }
  }
  async must(body) { const a = await this.ask(body); if (a.status !== 200) throw new Error(`${this.name}: ${body?.do} got ${a.status} ${a.error}`); return a; }
  /** Makes an account, the way the page does: a passkey, and then the same passkey used once. */
  async join(from, coin, by = this) { return this.ask({ do: "come in", from, name: this.name, coin, ...this.passkey, answer: by.signs((await this.ask({ do: "question" })).question) }); }
  text(text) { return this.must({ do: "text", from: "leo", text }); }
  async until(ok, what, most = 90) {
    for (const end = Date.now() + most * 1_000; Date.now() < end; await pause(700)) { const v = await this.ask(undefined, { query: "?watch" }); if (v.status === 200 && !v.guest && ok(v)) return v; }
    throw new Error(`${this.name} waited ${most} s for ${what}`);
  }
  async face(by = this) {
    const { id } = this.view.waiting, { face } = await this.must({ do: "face ask", id });
    return this.ask({ do: "face send", id, answers: face.challenges.map((c) => by.signs(c)) });
  }
  get last() { return this.view.leo.findLast((l) => l.kind === "text")?.text; }
}

/** A wallet somewhere else, with test money bought on the test market. */
async function walletWith(dollars) {
  // practice euros are Penny's own, so which ones they are follows from her secret
  process.env.PENNY_DATA = penny.home;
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
    has: async (code) => Number((await horizon.loadAccount(key.publicKey())).balances.find((b) => b.asset_code === code)?.balance ?? 0),
  };
}

let log = "";
const heard = (d) => { log += d; };
const env = { NEXT_PUBLIC_SITE_URL: HERE, PENNY_SEED: "", TELEGRAM_BOT_TOKEN: "", SENDBLUE_API_KEY: "" };
const penny = ownPenny({ port: PORT, name: "people", env, heard, ownSeed: true });
if (process.argv[2]) copyFileSync(join(process.argv[2], ".penny-seed"), join(penny.home, ".penny-seed"));
const started = async () => { while (!(await fetch(`${HERE}/api/health`).catch(() => null))?.ok) await pause(200); };
const open = async () => { for (const end = Date.now() + 170_000; !log.includes("penny: open"); await pause(300)) if (Date.now() > end) throw new Error(`not open: ${log.slice(-400)}`); };

const ada = new Phone("Ada"), ben = new Phone("Ben"), eve = new Phone("Eve");
let outside;
try {
  await penny.start(started);
  await open();
  // only now: before Penny opens, nobody has made the euros it wants to hold
  const wallet = walletWith(60);
  wallet.catch(() => {}); // it is waited for further down
  check(true, "Penny put her own contracts up, and opened");
  await pause(500);
  const first = /from=([\w-]+)/.exec(log)[1];

  check((await eve.join("a guess", "USD")).status === 422, "nobody gets in with a made-up invitation");
  check((await ada.join(first, "USD", eve)).status !== 200, "nobody gets in with a passkey they cannot use");
  if ((await ada.join(first, "USD")).status !== 200) throw new Error("Ada could not get in");
  check((await eve.join(first, "USD")).status === 422, "the first invitation works once");
  const { invite } = await ada.must({ do: "invite", name: "Ben" });
  check((await ben.ask(undefined, { invitation: invite.code })).guest?.from === "Ada", "Ben's page says who asked him");
  if ((await ben.join(invite.code, "EUR")).status !== 200) throw new Error("Ben could not get in");
  await Promise.all([ada, ben].map((p) => p.until((v) => v.me.ready, "an account")));
  check(true, "two accounts are open, each owned by a passkey only");

  const door = (await ada.must({ do: "add" })).add.address;
  outside = await wallet;
  await outside.pay(door, 40);
  const v = await ada.until((x) => x.balance > 0, "her money");
  check(v.balance === 4_000 && v.leo.filter((l) => l.outside).length === 1, "$40 from outside is hers, and told once", v.balance);

  await ada.text("send ben 10 for dinner");
  check(/^\$10 to Ben for dinner\. They get €\d/.test(ada.last), ada.last);
  await ada.text("yes");
  await ada.until((x) => !x.moving, "the payment");
  const got = await ben.until((x) => x.me.euros > 0, "his euros", 20);
  check(ada.view.balance === 3_000 && got.leo.at(-1).name === "Ada", `Ben got €${got.me.euros / 100} from Ada`, ada.view.balance);

  await ada.must({ do: "limit", cents: 1_500 });
  const more = await ada.must({ do: "limit", cents: 5_000 });
  check(!!more.prove && ada.view.dailyLimit === 1_500 && (await ada.ask({ do: "limit", cents: 5_000, answer: eve.signs(more.prove) })).status !== 200, "her limit only goes up with her passkey");
  await ada.text("send ben 8");
  await ada.text("yes");
  check(ada.view.waiting?.needs === "face" && !ada.view.moving, "above her limit, yes is not enough");
  await ada.face(eve);
  await ada.until((x) => !x.moving, "a refusal");
  check(ada.view.balance === 3_000, `with somebody else's face nothing moves: "${ada.last}"`, ada.view.balance);
  if (!ada.view.waiting) await ada.text("send ben 8");
  await ada.face();
  await ada.until((x) => !x.moving && x.balance === 2_200, "the payment by face");
  check(true, "with her own face it goes");

  const has = (await ben.until((x) => x.me.euros > got.me.euros, "more euros", 20)).me.euros;
  check((await ben.ask({ do: "take out", cents: 500, coin: "EUR", to: door.replace(/^G/, "C") })).status === 422, "money cannot be sent to a wrong address");
  await ben.must({ do: "take out", cents: 500, coin: "EUR", to: outside.address });
  await ben.text("yes");
  await pause(1_000);
  check((await outside.has("EURC")) === 0 && !ben.view.moving, `taking out needs a face: "${ben.last}"`);
  await ben.face();
  await ben.until((x) => !x.moving && x.me.euros === has - 500, "his money going out");
  check((await outside.has("EURC")) === 5, "€5 are in Ben's own wallet");

  await ada.text("send ben 3");
  ada.text("yes").catch(() => {});
  await pause(700);
  await penny.stop();
  log = "";
  await penny.start(started);
  await ada.until((x) => !x.moving && x.balance === 1_900, "the payment the stop cut in two", 120);
  check(true, "the plug was pulled in the middle of a payment, and it went out once");

  await ada.must({ do: "sign out" });
  check(!!(await ada.ask()).guest, "signed out");
  const q = (await ada.ask({ do: "question" })).question;
  check((await eve.ask({ do: "sign in", credentialId: ada.passkey.credentialId, answer: eve.signs(q) })).status !== 200, "nobody signs in as Ada without her passkey");
  await ada.must({ do: "sign in", credentialId: ada.passkey.credentialId, answer: ada.signs(q) });
  check(ada.view.balance === 1_900, "Ada does");

  await penny.stop();
  const { wrong, close } = await penny.compare((c) => c.me.name);
  close();
  check(!wrong, "Penny and the ledger agree on everybody's money");

  // her file is gone, and only the secret is left
  const bare = mkdtempSync(join(tmpdir(), "penny-bare-"));
  copyFileSync(join(penny.home, ".penny-seed"), join(bare, ".penny-seed"));
  log = "";
  await penny.start(started, { PENNY_DATA: bare });
  await open();
  const again = (await ada.ask({ do: "question" })).question;
  await ada.must({ do: "sign in", credentialId: ada.passkey.credentialId, answer: ada.signs(again) });
  await ada.must({ do: "name", name: "Ada" });
  await ada.until((x) => x.balance === 1_900, "her balance, from the ledger");
  check(true, "Penny's file was lost, and Ada's passkey found her money again");
} catch (e) {
  bad++;
  console.log(`${at()}  BROKE  ${e.message}`);
}
await penny.stop();
console.log(bad ? `\n${bad} wrong. The end of what the server said:\n${log.slice(-1_500)}` : `\nAll of it held. Her folder: ${penny.home}`);
process.exit(bad ? 1 : 0);
