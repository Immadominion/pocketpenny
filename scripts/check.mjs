/* Looks at a live Penny from outside, the way a visitor and a chat app would:
     npm run check -- https://its.address
   It only reads. What it sends is a text from a made-up site, and one that pretends to come
   from iMessage. Penny has to turn both away. */
const base = process.argv[2];
if (!base || !URL.canParse(base)) {
  console.error("Which address? npm run check -- https://its.address");
  process.exit(1);
}
const root = new URL(base), here = root.origin, local = ["localhost", "127.0.0.1", "[::1]"].includes(root.hostname);
const PAGES = ["/", "/try", "/app"];

let bad = 0;
const say = (ok, what, more = "") => {
  if (!ok) bad++;
  console.log(`${ok ? "ok " : "NO "}  ${what}${more ? `: ${more}` : ""}`);
  return ok;
};
/** Never throws: no answer is an answer too. */
async function get(at, init = {}) {
  try {
    const res = await fetch(new URL(at, here), { redirect: "manual", signal: AbortSignal.timeout(30_000), ...init });
    const bytes = Buffer.from(await res.arrayBuffer());
    return { status: res.status, type: res.headers.get("content-type") ?? "", headers: res.headers, bytes, text: () => bytes.toString() };
  } catch (e) {
    return { status: 0, type: "", headers: new Headers(), bytes: Buffer.alloc(0), text: () => "", why: e.cause?.code ?? e.message };
  }
}
const cache = new Map();
const once = (at) => { const u = new URL(at, here).href; if (!cache.has(u)) cache.set(u, get(u)); return cache.get(u); };
const plain = (s) => s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
/** Every tag of one kind, as its attributes. */
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\s([^>]*)>`, "g"))]
  .map((m) => Object.fromEntries([...m[1].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((a) => [a[1].toLowerCase(), plain(a[2] ?? "")])));

// ---------- is it up ----------
if (local) console.log("-    this is a local copy, so https is not checked");
else {
  say(root.protocol === "https:", "it is on https, which Face ID needs");
  const http = await get(`http://${root.host}/`);
  say([301, 308].includes(http.status) && (http.headers.get("location") ?? "").startsWith("https://"), "http goes to https", `${http.status || http.why}`);
}
const health = await get("/api/health");
say(health.status === 200 && health.text() === '{"ok":true}', "it says it is well", `${health.status || health.why}`);

// ---------- do the pages have their looks ----------
// The main stylesheet is the one with the letters and the page colour in it. A build once left it out,
// and every page still answered 200. So: each page has to link it, and it has to come.
const isMain = (css) => /font-family:\s*["']?Clash Display/.test(css) && /\.bg-bone\b/.test(css);
const shown = {}, main = {};
for (const at of PAGES) {
  const page = await get(at), html = shown[at] = page.text();
  // where people are real, trying it out happens at the demo's address
  const away = page.status === 307 && at === "/try" ? page.headers.get("location") : null;
  if (away && new URL(away, here).origin !== here) { say(new URL(away).protocol === "https:", `${at} goes to the try-out`, away); continue; }
  if (!say(page.status === 200 && page.type.startsWith("text/html"), `${at} opens`, `${page.status || page.why}`)) continue;

  const links = tags(html, "link"), sheets = links.filter((l) => l.rel === "stylesheet").map((l) => l.href);
  const got = await Promise.all(sheets.map(async (href) => ({ href, ...(await once(href)) })));
  const lost = got.filter((g) => g.status !== 200 || !g.type.startsWith("text/css") || !g.bytes.length);
  say(sheets.length > 0 && !lost.length, `${at} gets every stylesheet it links`, lost.map((g) => `${g.href} ${g.status || g.why}`).join(", ") || `${sheets.length}`);
  main[at] = got.find((g) => g.status === 200 && isMain(g.text()))?.href;
  say(!!main[at], `${at} has the main stylesheet`, main[at] ?? "it is not among them");

  const rest = [...new Set([...tags(html, "script").map((s) => s.src), ...links.filter((l) => l.rel !== "stylesheet").map((l) => l.href), ...tags(html, "img").map((i) => i.src)])]
    .filter((u) => u && !u.startsWith("data:"));
  const gone = (await Promise.all(rest.map(async (u) => ({ u, r: await once(u) })))).filter(({ r }) => r.status !== 200);
  say(!gone.length, `${at} gets its scripts, fonts and pictures`, gone.map(({ u, r }) => `${u} ${r.status || r.why}`).join(", ") || `${rest.length}`);
  const outside = [...rest, ...sheets].filter((u) => new URL(u, here).origin !== here);
  say(!outside.length, `${at} asks nothing of any other site`, outside.join(", "));
}
const css = main["/"] ? (await once(main["/"])).text() : "";
const fonts = [...new Set([...css.matchAll(/url\(["']?([^"')]+\.woff2)/g)].map((m) => m[1]))];
const noFont = (await Promise.all(fonts.map(async (u) => ({ u, r: await once(u) })))).filter(({ r }) => r.status !== 200 || r.bytes.subarray(0, 4).toString() !== "wOF2");
say(fonts.length > 0 && !noFont.length, "every font in it comes", noFont.map(({ u, r }) => `${u} ${r.status || r.why}`).join(", ") || `${fonts.length}`);

// ---------- do the buttons go somewhere ----------
// A chat link pasted without its https once became a page of ours that was not there.
const doors = [...new Set(PAGES.flatMap((at) => tags(shown[at] ?? "", "a").map((a) => a.href).filter((u) => u && !u.startsWith("#") && URL.canParse(u, here + at)).map((u) => new URL(u, here + at))).filter((u) => u.origin === here).map((u) => u.pathname + u.search))];
const dead = (await Promise.all(doors.map(async (u) => ({ u, r: await once(u) })))).filter(({ r }) => r.status !== 200);
say(doors.length > 0 && !dead.length, "every button that stays here opens", dead.map(({ u, r }) => `${u} ${r.status || r.why}`).join(", ") || `${doors.length}`);

// ---------- what a slow line gets first ----------
const heavy = ["/rive/rive.wasm", "/danfo-3d.glb", "/cursor.riv"];
const early = heavy.filter((u) => shown["/"]?.includes(`href="${u}"`));
say(!early.length, "the words do not wait for the van or the cursor", early.join(", "));
const late = (await Promise.all([...heavy, "/brand/penny-badge.webp"].map(async (u) => ({ u, r: await get(u, { method: "HEAD" }) })))).filter(({ r }) => r.status !== 200);
say(!late.length, "the van and the cursor are there when asked for", late.map(({ u, r }) => `${u} ${r.status || r.why}`).join(", "));

// ---------- headers ----------
const front = await get("/app"), want = {
  "content-security-policy": /default-src 'self'.*frame-ancestors 'none'/, "x-frame-options": /^DENY$/, "x-content-type-options": /^nosniff$/,
  "referrer-policy": /^strict-origin-when-cross-origin$/, "permissions-policy": /payment=\(\)/, "strict-transport-security": /max-age=\d{7,}/,
};
const wrong = Object.entries(want).filter(([k, v]) => !v.test(front.headers.get(k) ?? "")).map(([k]) => k);
say(!wrong.length, "the safety headers are there", wrong.join(", "));
say(!front.headers.has("set-cookie"), "looking at a page leaves no cookie");
// empty on purpose: were it let in, there would still be nothing in it to do
const stranger = await get("/api/penny", { method: "POST", headers: { origin: "https://somewhere-else.example", "content-type": "application/json" }, body: "{}" });
say(stranger.status === 403, "another site cannot text Penny for you", `${stranger.status || stranger.why}`);
// the same answer whether Penny is on iMessage or not, so this does not say which. A 410 would make the real sender forget her.
const forged = await get("/api/imessage/not-the-address", { method: "POST", headers: { "sb-signing-secret": "not-the-secret", "content-type": "application/json" }, body: "{}" });
say(forged.status === 404, "nobody can make up an iMessage", `${forged.status || forged.why}`);

// ---------- what a chat shows when somebody sends the link ----------
for (const at of PAGES) {
  if (!shown[at]) continue;
  const metas = tags(shown[at], "meta"), of = (k) => metas.find((m) => m.property === k || m.name === k)?.content ?? "";
  const missing = ["og:title", "og:description", "og:image", "og:url", "twitter:card"].filter((k) => !of(k));
  if (!say(!missing.length, `${at} has a link preview`, missing.join(", "))) continue;
  const off = ["og:image", "og:url"].filter((k) => !URL.canParse(of(k)) || new URL(of(k)).origin !== here);
  if (!say(!off.length, `${at} preview points at this address`, off.map((k) => `${k} is ${of(k)}. NEXT_PUBLIC_SITE_URL has to be set when it is built`).join("; "))) continue;
  const picture = await once(of("og:image")), kb = Math.round(picture.bytes.length / 1024);
  // some chat apps leave out a picture that is heavier than this
  say(picture.status === 200 && /^image\/(png|jpeg)/.test(picture.type) && kb > 0 && kb < 600, `${at} preview picture comes`, `${picture.status || picture.why} ${picture.type} ${kb} KB`);
}

console.log(bad ? `\n${bad} to fix.` : "\nAll good. Still by hand: a payment, Face ID on a phone, and the link sent in a chat.");
process.exit(bad ? 1 : 0);
