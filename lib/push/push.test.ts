// A knock with nothing in it, signed by us, only ever to a real push service, and the news it is about, once.
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { test } from "node:test";
import { isNo } from "../accounts/no.ts";
import { inMemory } from "../keep.ts";
import { createNews } from "./news.ts";
import { createPush } from "./push.ts";
import { createVapid, pushSecret } from "./vapid.ts";

const derive = (what: string) => `pretend ${what}`.padEnd(22, ".");
const vapid = createVapid(pushSecret(derive), "https://pennywise.test");
const at = (n: number | string) => `https://fcm.googleapis.com/fcm/send/${n}`;

/** A push service that writes down what it was asked, and answers as told. */
function world(answer: (url: string) => number | Error = () => 201) {
  const calls: { url: string; init: RequestInit }[] = [];
  const go = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const said = answer(url);
    if (said instanceof Error) throw said;
    return new Response(null, { status: said });
  }) as typeof fetch;
  const keep = inMemory();
  return { keep, calls, push: createPush(keep, vapid, go, 5) };
}
const asked = (w: { calls: { url: string }[] }) => w.calls.map((c) => c.url);

test("the same secret gives the same key, and another gives another", () => {
  assert.equal(createVapid(pushSecret(derive), "https://pennywise.test").publicKey, vapid.publicKey);
  assert.notEqual(createVapid(pushSecret((w) => derive(`other ${w}`)), "https://pennywise.test").publicKey, vapid.publicKey);
  const point = Buffer.from(vapid.publicKey, "base64url");
  assert.deepEqual([point.length, point[0]], [65, 4]);
});

test("the header is signed with our key, for that push service, for less than twelve hours", () => {
  const now = Date.now(), header = vapid.headerFor("https://web.push.apple.com/abc", now);
  const [, jwt, k] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(header)!;
  assert.equal(k, vapid.publicKey);
  const [head, claims, signature] = jwt.split("."), point = Buffer.from(k, "base64url");
  const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
  assert.equal(verify("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")), true);
  const said = JSON.parse(Buffer.from(claims, "base64url").toString()), ahead = said.exp - now / 1000;
  assert.deepEqual([said.aud, said.sub], ["https://web.push.apple.com", "https://pennywise.test"]);
  assert.ok(ahead > 3600 && ahead <= 12 * 3600);
  // the same one for a while, another for another service, a new one later
  assert.equal(vapid.headerFor("https://web.push.apple.com/def", now + 60_000), header);
  assert.notEqual(vapid.headerFor(at(1), now), header);
  assert.notEqual(vapid.headerFor("https://web.push.apple.com/abc", now + 3_600_000), header);
});

test("only a real push service is ever called", () => {
  const { push } = world();
  for (const good of [at(1), "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://api.push.apple.com/x", "https://wns2-db5p.notify.windows.com/w/?token=x"])
    push.add("good", { endpoint: good });
  for (const bad of [
    "http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://[::1]/x", "https://fcm.googleapis.com.evil.com/x", "https://user@fcm.googleapis.com/x",
    "https://:pass@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://evilpush.apple.com/x", "https://push.apple.com/x", "https://evil.com/.push.apple.com",
    "https://evil.com\\@fcm.googleapis.com/x", at("a".repeat(1000)), "not an address", "", 7, undefined,
  ])
    assert.throws(() => push.add("bad", { endpoint: bad }), (e) => isNo(e) && e.message === "This browser can't get notifications.", String(bad));
  for (const bad of [null, undefined, "x"]) assert.throws(() => push.add("bad", bad), isNo);
  assert.equal(push.has("bad"), false);
});

test("a knock is empty, and says how long to hold it", async () => {
  const w = world();
  w.push.add("maya", { endpoint: at(1), keys: { auth: "not kept" } });
  await w.push.knock("maya");
  const [{ url, init }] = w.calls, headers = init.headers as Record<string, string>;
  assert.deepEqual([url, init.method, init.body, init.redirect], [at(1), "POST", undefined, "error"]);
  assert.deepEqual([headers.TTL, headers.Urgency, headers["Content-Length"]], ["86400", "high", "0"]);
  assert.match(headers.Authorization, /^vapid t=/);
  assert.ok(init.signal);
  const [[id, kept]] = w.keep.all<object>("push");
  assert.equal(id.includes("fcm"), false);
  assert.deepEqual(Object.keys(kept).sort(), ["at", "chat", "endpoint"]);
});

test("gone is forgotten, other trouble is not, and nothing is thrown or given away", async (t) => {
  const warned: string[] = [];
  t.mock.method(console, "warn", (line: string) => void warned.push(line));
  const answers: Record<string, number | Error> = { [at("gone")]: 410, [at("missing")]: 404, [at("busy")]: 500, [at("down")]: new TypeError(`could not reach ${at("down")}`) };
  const w = world((url) => answers[url] ?? 201);
  for (const endpoint of Object.keys(answers)) w.push.add("maya", { endpoint });
  await w.push.knock("maya");
  assert.deepEqual(w.keep.all<{ endpoint: string }>("push").map(([, s]) => s.endpoint).sort(), [at("busy"), at("down")]);
  assert.equal(warned.length, 2);
  assert.ok(warned.every((line) => line.includes("fcm.googleapis.com") && !line.includes("/fcm/send")));
});

test("the ninth browser takes the place of the oldest, and adding one again adds nothing", async () => {
  const w = world();
  for (let n = 1; n <= 8; n++) w.push.add("maya", { endpoint: at(n) });
  w.push.add("maya", { endpoint: at(1) });
  w.push.add("maya", { endpoint: at(9) });
  await w.push.knock("maya");
  assert.deepEqual(asked(w), [3, 4, 5, 6, 7, 8, 1, 9].map((n) => at(n)));
});

test("a browser belongs to whoever turned it on last, and only they can turn it off", async () => {
  const w = world();
  w.push.add("maya", { endpoint: at(1) });
  w.push.add("leo", { endpoint: at(1) });
  assert.deepEqual([w.push.has("maya"), w.push.has("leo")], [false, true]);
  w.push.drop("maya", at(1));
  assert.equal(w.push.has("leo"), true);
  w.push.drop("leo", at(1));
  assert.equal(w.push.has("leo"), false);
  w.push.add("leo", { endpoint: at(1) });
  w.push.add("leo", { endpoint: at(2) });
  w.push.dropAll("leo", at(2));
  assert.equal(w.push.has("leo"), true, "the one in their hand goes on");
  w.push.dropAll("leo");
  assert.equal(w.push.has("leo"), false);
});

test("knocks close together are one, later ones are not", async () => {
  const w = world();
  w.push.add("maya", { endpoint: at(1) });
  await Promise.all([w.push.knock("maya"), w.push.knock("maya")]);
  assert.equal(w.calls.length, 1);
  await w.push.knock("maya");
  assert.equal(w.calls.length, 2);
  await w.push.knock("nobody");
  assert.equal(w.calls.length, 2);
});

test("everybody who asks hears the last five of it, oldest first, from where they left off", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-25T12:00:00Z") });
  const news = createNews(inMemory());
  for (let n = 1; n <= 7; n++) news.tell("maya", { title: `n${n}` });
  news.tell("leo", { title: "his", body: "words", to: "/app/history#line=3" });
  const taken = news.since("maya", 0);
  assert.deepEqual(taken.map((i) => i.title), ["n3", "n4", "n5", "n6", "n7"]);
  assert.equal(new Set(taken.map((i) => i.at)).size, 5);
  assert.deepEqual(news.since("maya", 0), taken, "one who asks takes nothing from the next");
  assert.deepEqual(news.since("maya", taken[3].at).map((i) => i.title), ["n7"]);
  assert.deepEqual(news.since("maya", taken[4].at), []);
  assert.deepEqual(news.since("leo", 0).map((i) => [i.title, i.body, i.to]), [["his", "words", "/app/history#line=3"]]);
});

test("what matters is not pushed out by five payments of a cent", () => {
  const news = createNews(inMemory());
  news.tell("maya", { title: "lost", stays: true });
  for (let n = 1; n <= 9; n++) news.tell("maya", { title: `n${n}` });
  assert.deepEqual(news.since("maya", 0).map((i) => i.title), ["lost", "n6", "n7", "n8", "n9"]);
});

test("news older than a day is not told", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const news = createNews(inMemory());
  news.tell("maya", { title: "old" });
  t.mock.timers.setTime(1_000_000 + 86_400_000 - 5);
  news.tell("maya", { title: "new" });
  t.mock.timers.setTime(1_000_000 + 86_400_000);
  assert.deepEqual(news.since("maya", 0).map((i) => i.title), ["new"]);
});

test("news only ever leads to our own pages", () => {
  const news = createNews(inMemory());
  const to = (where?: string) => { news.tell("maya", { title: "x", to: where }); return news.since("maya", 0).at(-1)!.to; };
  for (const good of ["/", "/app", "/app/you", "/claim#from=ab_c-d"]) assert.equal(to(good), good);
  for (const bad of [undefined, "", "//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/app?x=1", "/..", "app", "/app\n"]) assert.equal(to(bad), "/app", String(bad));
});
