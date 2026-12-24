/* A Penny of a script's own, to be stopped and started at will: her own port, and a new,
   empty folder. She pays with real test money, so in the end her word can be held against
   the ledger's. Used by the two scripts that pretend to be a chat app. */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** `heard` is told whatever the server prints. With a `site`, it is one that is running already, and only `app` is of use.
    With `ownSeed` she has a secret of her own, too, and so starts with nothing. */
export function ownPenny({ port, name, env, heard = () => {}, site, ownSeed }) {
  const home = site ? "" : mkdtempSync(join(tmpdir(), `penny-${name}-`));
  if (home && !ownSeed && existsSync(".penny-seed")) copyFileSync(".penny-seed", join(home, ".penny-seed"));
  site ??= `http://127.0.0.1:${port}`;
  let server, cookie = "", seen;
  // also when the script itself breaks
  process.on("exit", () => server?.kill("SIGKILL"));
  return {
    site, home,
    /** `ready` settles once she can be spoken to. */
    async start(ready, more = {}) {
      server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", `${port}`], {
        env: { ...process.env, PENNY_DATA: home, ...env, ...more }, stdio: ["ignore", "pipe", "pipe"],
      });
      server.stdout.on("data", heard);
      server.stderr.on("data", (d) => { heard(d); process.stdout.write(`server        ${d}`); });
      await Promise.race([ready(), pause(40_000).then(() => { throw new Error("Penny did not start"); })]);
    },
    /** The plug, not a goodbye. */
    stop: () => new Promise((r) => { server.once("exit", r); server.kill("SIGKILL"); }),
    /** Leo's phone, with Penny's own app on it. */
    async app(body) {
      if (body && !cookie) await this.app();
      const res = await fetch(`${site}/api/penny`, {
        method: body ? "POST" : "GET", headers: { cookie, origin: site, "content-type": "application/json" },
        ...(body ? { body: JSON.stringify({ ...body, seen }) } : {}),
      });
      cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      if (!res.ok) throw new Error(`the app got ${res.status}`);
      const view = await res.json();
      seen = view.waiting?.id;
      return view;
    },
    /** The ledger's word against Penny's, for every chat. `of` gives a chat's name. Answers with how many are wrong, and what is in her file. */
    async compare(of) {
      const { DatabaseSync } = await import("node:sqlite");
      const [{ balanceOf }, { net }] = await Promise.all([import("../lib/pay/stellar.ts"), import("../lib/pay/network.ts")]);
      const db = new DatabaseSync(join(home, "penny.db"));
      const rows = (kind) => db.prepare("SELECT value FROM kept WHERE kind = ?").all(kind).map((r) => JSON.parse(r.value));
      let wrong = 0;
      const chats = rows("chat").filter((c) => c.visitor);
      for (const chat of chats) {
        let holds, euros;
        for (let n = 1; holds == null; n++) {
          try {
            euros = Math.floor(Number(await balanceOf(net.euro.contract, chat.visitor.account)) / 100_000);
            holds = Number(await balanceOf(net.dollar.contract, chat.visitor.account)) / 100_000;
          }
          catch (e) { if (n === 8) throw e; await pause(1_000 * n); }
        }
        const right = holds === chat.account.balance && euros === (chat.account.euros ?? 0);
        if (!right) wrong++;
        console.log(`${right ? "Right" : "WRONG"}: ${of(chat)} has $${chat.account.balance / 100} says Penny, $${holds / 100} says the ledger.${euros ? ` €${(chat.account.euros ?? 0) / 100} and €${euros / 100}.` : ""} ${chat.account.sent.length} sent, ${chat.account.got?.length ?? 0} got.`);
      }
      return { wrong, chats, rows, close: () => db.close() };
    },
  };
}
