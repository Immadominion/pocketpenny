// Showing a username on another app's own page, and an address by mail. No app is ever asked here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isNo } from "../accounts/no.ts";
import type { AppId, Handle } from "../handles.ts";
import { byResend, codeBy, createMail } from "./mail.ts";
import { backAt, begin, DOORS, finish, keysOf } from "./signin.ts";

const SITE = "https://pennywise.test", KEYS = { id: "our id", secret: "our secret" };
type Call = { url: string; body: string; headers: Record<string, string> };
/** Another app, pretended: a key for a code, and then who that is. */
function other(who: object, status = 200) {
  const calls: Call[] = [];
  const go = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: `${init.body ?? ""}`, headers: init.headers as Record<string, string> });
    return new Response(JSON.stringify(init.method === "POST" ? { access_token: "a key", token_type: "bearer" } : who), { status });
  }) as unknown as typeof fetch;
  return { calls, go };
}
async function round(app: AppId, who: object) {
  const { url, hold } = begin(app, SITE, KEYS), asked = new URL(url).searchParams, o = other(who);
  return { asked, url, hold, ...o, proved: await finish(app, SITE, KEYS, { code: "a code", state: asked.get("state") }, hold, o.go) };
}

test("each app says who somebody is in its own way", async () => {
  const says: [AppId, object, object | null][] = [
    ["x", { data: { id: "11", username: "Leo_Test" } }, { app: "x", name: "leo_test", uid: "11" }],
    ["discord", { id: "12", username: "leo.test", discriminator: "0" }, { app: "discord", name: "leo.test", uid: "12" }],
    ["discord", { id: "12", username: "leo", discriminator: "1234" }, null],
    ["github", { id: 13, login: "Leo-Test" }, { app: "github", name: "leo-test", uid: "13" }],
    ["twitch", { client_id: "our id", login: "leo_test", user_id: "14" }, { app: "twitch", name: "leo_test", uid: "14" }],
    ["twitch", { client_id: "somebody else's", login: "leo_test", user_id: "14" }, null],
    ["reddit", { id: "15", name: "Leo_Test" }, { app: "reddit", name: "leo_test", uid: "15" }],
    ["email", { sub: "16", email: "leo@gmail.com", email_verified: true }, { app: "email", name: "leo@gmail.com", uid: "16" }],
    ["email", { sub: "17", email: "leo@example.com", email_verified: "true", hd: "example.com" }, { app: "email", name: "leo@example.com", uid: "17" }],
    ["email", { email: "leo@example.com", email_verified: true }, null],
    ["email", { email: "leo@gmail.com", email_verified: false }, null],
    ["x", {}, null],
    ["github", { id: 1, login: "https://github.com/leo" }, null],
  ];
  for (const [app, who, expected] of says) assert.deepEqual((await round(app, who)).proved, expected, `${app} ${JSON.stringify(who)}`);
});

test("Telegram says who they are along with the key, and only what is from it, for us and still good counts", async () => {
  const sealed = (said: object) => `x.${Buffer.from(JSON.stringify(said)).toString("base64url")}.x`, soon = Date.now() / 1_000 + 60;
  const said = { iss: "https://oauth.telegram.org", aud: KEYS.id, exp: soon, sub: "99", id: 7, preferred_username: "Leo_Test" };
  const come = async (id_token?: unknown) => {
    const { url, hold } = begin("telegram", SITE, KEYS), go = (async () => new Response(JSON.stringify({ access_token: "a key", id_token }))) as unknown as typeof fetch;
    return finish("telegram", SITE, KEYS, { code: "a code", state: new URL(url).searchParams.get("state") }, hold, go);
  };
  // by the number our bot knows them by too
  assert.deepEqual(await come(sealed(said)), { app: "telegram", name: "leo_test", uid: "7" });
  for (const not of [undefined, "", "x.y.z", sealed({ ...said, iss: "https://evil.test" }), sealed({ ...said, aud: "somebody else" }), sealed({ ...said, exp: 1 }), sealed({ ...said, exp: undefined }), sealed({ ...said, preferred_username: undefined })]) assert.equal(await come(not), null);
});

test("they are only believed in the browser that left, once it is back with what it left with", async () => {
  const { url, hold } = begin("x", SITE, KEYS), state = new URL(url).searchParams.get("state"), o = other({ data: { id: "1", username: "leo_test" } });
  const theirs = begin("x", SITE, KEYS).hold;
  for (const [back, held] of [
    [{ code: "c", state: "made up" }, hold], [{ code: "c", state }, theirs], [{ code: "c", state }, undefined], [{ code: "c", state: null }, hold],
    [{ code: null, state }, hold], [{ code: "c", state }, hold.replace("x.", "github.")], [{ code: "c", state: "" }, "x..word"],
  ] as const) assert.equal(await finish("x", SITE, KEYS, back, held, o.go), null);
  assert.equal(o.calls.length, 0, "and nobody was asked anything");
});

test("the way out: our own address back, the least there is to ask for, and a word only we have", async () => {
  for (const app of Object.keys(DOORS) as AppId[]) {
    const { asked, url, hold, calls } = await round(app, {});
    assert.equal(asked.get("redirect_uri"), `${SITE}/api/in/${app}/back`);
    assert.equal(asked.get("redirect_uri"), backAt(SITE, app));
    assert.ok(url.startsWith("https://") && !url.includes(KEYS.secret) && !url.includes("our+id"));
    const word = hold.split(".")[2];
    assert.ok(!url.includes(word));
    assert.equal(asked.has("code_challenge"), !!DOORS[app]!.pkce);
    assert.equal(calls[0].body.includes(word), !!DOORS[app]!.pkce);
    assert.equal(calls[0].body.includes("secret"), !DOORS[app]!.basic);
  }
});

test("an app that says no leaves nothing in the error but a number", async () => {
  const { url, hold } = begin("github", SITE, KEYS), o = other({ error: "leo_test a key" }, 401);
  await assert.rejects(finish("github", SITE, KEYS, { code: "a code", state: new URL(url).searchParams.get("state") }, hold, o.go), (e: Error) => e.message === "github sign-in: 401");
});

test("an app is on once both of its keys are there, and only one we know", () => {
  assert.deepEqual(keysOf("x", { X_CLIENT_ID: "a", X_CLIENT_SECRET: " b " }), { id: "a", secret: "b" });
  for (const [app, env] of [["x", { X_CLIENT_ID: "a" }], ["x", { X_CLIENT_ID: "a", X_CLIENT_SECRET: " " }], ["constructor", {}], ["telegram", {}]] as const) assert.equal(keysOf(app, env), undefined);
});

// ---------- by mail ----------

const leo: Handle = { app: "email", name: "leo@example.com" };
const refused = (words: RegExp) => (e: unknown) => isNo(e) && words.test(e.message);
function post() {
  const sent: { to: string; code: string }[] = [];
  return { sent, mail: createMail(async (to, code) => void sent.push({ to, code })) };
}
const wrong = (code: string) => `${(Number(code) + 1) % 1_000_000}`.padStart(6, "0");

test("six numbers, where they were asked for, once", async () => {
  const { sent, mail } = post(), word = await mail.ask(leo, "a"), other = await mail.ask({ app: "email", name: "eve@example.com" }, "b");
  assert.match(sent[0].code, /^\d{6}$/);
  assert.throws(() => mail.answer(undefined, sent[0].code), refused(/too old/));
  if (sent[0].code !== sent[1].code) assert.throws(() => mail.answer(other, sent[0].code), refused(/not it/), "not in another browser");
  assert.deepEqual(mail.answer(word, ` ${sent[0].code.slice(0, 3)} ${sent[0].code.slice(3)} `), leo);
  assert.throws(() => mail.answer(word, sent[0].code), refused(/too old/));
});
test("five tries and ten minutes", async () => {
  const { sent, mail } = post(), now = Date.now(), word = await mail.ask(leo, "a", now), bad = wrong(sent[0].code);
  for (let i = 0; i < 4; i++) assert.throws(() => mail.answer(word, bad), refused(/Look again/));
  assert.throws(() => mail.answer(word, bad), refused(/last try/));
  assert.throws(() => mail.answer(word, sent[0].code), refused(/too old/));
  const late = await mail.ask(leo, "a", now);
  assert.throws(() => mail.answer(late, sent[1].code, now + 10 * 60_000), refused(/too old/));
});
test("three mails an hour to one address, whoever asks, and ten from one asker", async () => {
  const { sent, mail } = post(), now = Date.now();
  for (const asker of ["a", "b", "c"]) await mail.ask(leo, asker, now);
  await assert.rejects(mail.ask(leo, "d", now), refused(/three already/));
  for (let i = 0; i < 9; i++) await mail.ask({ app: "email", name: `made-up-${i}@example.com` }, "a", now);
  await assert.rejects(mail.ask({ app: "email", name: "one-more@example.com" }, "a", now), refused(/a lot of mail/));
  await mail.ask(leo, "d", now + 3_600_001);
  assert.equal(sent.length, 13);
});
test("mail that does not go out says so to them, and says no address to the log", async () => {
  const send = byResend("a key", "Pocketpenny <hello@pennywise.test>", (async () => new Response("leo@example.com is wrong", { status: 422 })) as unknown as typeof fetch);
  await assert.rejects(send("leo@example.com", "123456 is your code", "123456"), (e: Error) => e.message === "status 422");
  await assert.rejects(createMail(codeBy(send)).ask(leo, "a"), refused(/can't send mail/));
});
