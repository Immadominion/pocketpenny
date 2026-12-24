import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { sealed, unsealed } from "../pay/keys.ts";
import { createApi, SendblueSaid } from "./api.ts";
import { opens, pathFor } from "./door.ts";

const ADA = "+12025550101", PENNY = "+12025550100";
type Asked = { method: string; url: string; headers: IncomingHttpHeaders; body: Record<string, unknown> };
const asked: Asked[] = [];
/** what to answer, one after another. "gone" cuts the line. */
let answers: ([number, unknown] | "gone")[] = [];
const server = createServer(async (req, res) => {
  let raw = "";
  for await (const part of req) raw += part;
  asked.push({ method: req.method!, url: req.url!, headers: req.headers, body: raw ? JSON.parse(raw) : {} });
  const next = answers.shift() ?? [200, {}];
  if (next === "gone") return void req.socket.destroy();
  res.writeHead(next[0], { "Content-Type": "application/json" }).end(typeof next[1] === "string" ? next[1] : JSON.stringify(next[1]));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
after(() => server.close());
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const api = createApi({ key: "the-key", secret: "the-secret", from: PENNY, base, tries: 2 });
const fresh = (...a: typeof answers) => { asked.length = 0; answers = a; };

test("sending: what they ask for, and the handle", async () => {
  fresh([200, { status: "QUEUED", message_handle: "h1", error_code: null }]);
  assert.equal(await api.send(ADA, "$5 to Dad. Send it?"), "h1");
  const [{ method, url, headers, body }] = asked;
  assert.deepEqual([method, url, headers["sb-api-key-id"], headers["sb-api-secret-key"]], ["POST", "/api/send-message", "the-key", "the-secret"]);
  assert.deepEqual(body, { number: ADA, from_number: PENNY, content: "$5 to Dad. Send it?" });
  // taken is taken, handle or not: it is not sent again
  fresh([200, { status: "QUEUED" }]);
  assert.equal(await api.send(ADA, "hi"), undefined);
  assert.equal(asked.length, 1);
});

test("a text that was not taken is an error, also when the answer looks fine, and holds no number", async () => {
  const no = async (final: boolean | "hushed", words: string, ...a: typeof answers) => {
    fresh(...a);
    await assert.rejects(api.send(ADA, "hi"), (e: SendblueSaid) => {
      assert.deepEqual([e.final, e.message], [final, words]);
      assert.ok(!`${e.stack} ${JSON.stringify(e)}`.includes("2025550101"));
      return true;
    });
    return asked.length;
  };
  const long = `cannot reach ${ADA}`;
  assert.equal(await no("hushed", "send: 200", [200, { status: "QUEUED", message_handle: "h", opted_out: true }]), 1);
  assert.equal(await no("hushed", "send: 400 OPTED_OUT", [400, { status: "DECLINED", error_key: "OPTED_OUT", error_message: long }]), 1);
  assert.equal(await no(true, "send: 200 10001", [200, { status: "ERROR", error_code: 10001, error_message: long }]), 1);
  assert.equal(await no(true, "send: 403", [403, { error_key: long, error_message: long }]), 1);
  assert.equal(await no(true, "send: 404", [404, "<html>"]), 1);
  // these may go later
  assert.equal(await no(false, "send: 401", [401, {}]), 1);
  assert.equal(await no(false, "send: 400 LINE_DAILY_LIMIT_REACHED", ...Array(2).fill([400, { status: "ERROR", error_code: 429, error_key: "LINE_DAILY_LIMIT_REACHED" }])), 2);
  assert.equal(await no(false, "send: 503", [503, {}], [503, long]), 2);
  assert.equal(await no(false, "send: no answer", "gone", "gone"), 2);
});

test("asked again after no answer, it is the same text. After a no, it is a new one", async () => {
  const names = () => asked.map((a) => a.headers["idempotency-key"]);
  fresh("gone", [200, { message_handle: "h" }]);
  assert.equal(await api.send(ADA, "hi"), "h");
  assert.equal(names()[0], names()[1]);
  fresh([500, {}], [200, { message_handle: "h" }]);
  await api.send(ADA, "hi");
  assert.notEqual(names()[0], names()[1]);
  assert.ok(names().every((n) => /^[\w-]{20,}$/.test(`${n}`)));
});

test("where a text has got to, and what came in, without a number in any address", async () => {
  for (const [status, fate] of [["SENT", "sent"], ["DELIVERED", "sent"], ["READ", "sent"], ["RECEIVED", "sent"], ["QUEUED", "going"], ["ACCEPTED", "going"], ["ERROR", "lost"], ["DECLINED", "lost"], ["SOMETHING", "going"]]) {
    fresh([200, { status, error_code: null }]);
    assert.equal(await api.fate("a/b c"), fate, status);
  }
  assert.equal(asked[0].url, "/api/status?handle=a%2Fb%20c");
  fresh([200, { status: "SENT", error_code: 10002 }]);
  assert.equal(await api.fate("h"), "lost");
  fresh([200, { status: "OK", data: [{ content: "yes" }] }]);
  assert.deepEqual(await api.since(Date.UTC(2026, 11, 24)), [{ content: "yes" }]);
  const q = new URL(asked[0].url, "http://x").searchParams;
  assert.deepEqual([q.get("created_at_gte"), q.get("is_outbound"), q.get("service"), q.has("number")], ["2026-12-24T00:00:00.000Z", "false", "iMessage", false]);
  fresh([200, { status: "DECLINED", error_key: "OPTED_OUT" }]);
  assert.equal(await api.fate("h"), "hushed");
  // it answered before, so a no now is not about the plan
  for (const status of [401, 403, 404]) {
    fresh([status, {}], [status, {}]);
    await assert.rejects(api.fate("h"), new RegExp(`status: ${status}`));
    await assert.rejects(api.since(0), new RegExp(`messages: ${status}`));
  }
  const other = createApi({ key: "k", secret: "s", from: PENNY, base, tries: 1 });
  for (const status of [402, 403, 404]) { fresh([status, {}], [status, {}]); assert.deepEqual([await other.fate("h"), await other.since(0)], [null, null]); }
  for (const status of [401, 503]) { fresh([status, {}], [status, {}]); await assert.rejects(other.fate("h"), new RegExp(`status: ${status}`)); }
});

test("the door: both the address and the header, and never without a long secret", () => {
  const secret = "s".repeat(40), address = pathFor(secret).split("/").at(-1)!;
  assert.match(pathFor(secret), /^\/api\/imessage\/[\w-]{43}$/);
  assert.ok(!pathFor(secret).includes(secret));
  assert.ok(opens(secret, address, secret));
  for (const [a, h] of [[address, "t".repeat(40)], [address, null], [address, ""], ["x", secret], ["", secret], [secret, secret], [address, `${secret} `], [`${address}x`, secret]] as const) assert.ok(!opens(secret, a, h), `${a} ${h}`);
  for (const short of ["", "short"]) assert.ok(!opens(short, pathFor(short).split("/").at(-1)!, short));
});

test("what is locked away opens only as it was", () => {
  const box = sealed(ADA);
  assert.equal(unsealed(box), ADA);
  assert.notEqual(box, sealed(ADA));
  assert.ok(!Buffer.from(box, "base64url").toString("latin1").includes("2025550101"));
  const bent = Buffer.from(box, "base64url");
  bent[14] ^= 1;
  assert.throws(() => unsealed(bent.toString("base64url")));
});
