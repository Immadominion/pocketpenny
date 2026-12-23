/* Pretend visitors, real test payments. Each one does what a browser does:
   opens the page, texts, says yes, and waits until the money has landed.

   npm run crowd             two people at the same moment
   npm run crowd -- 20 9     twenty people, nine seconds apart */

const BASE = process.env.PENNY_URL || "http://localhost:5210";
const [people = 2, apart = 0] = process.argv.slice(2).map(Number);
const CHATS = [
  ["send maya 20 for dinner", "yes"],
  ["send maya 20 for dinner", "actually make it 10", "yh"],
  ["send dad and sam 10 each", "ok"],
  ["pay maya 15 for the taxi", "send it"],
];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function visit(n) {
  await pause(n * apart * 1_000);
  let cookie = "";
  const go = async (body) => {
    const r = await fetch(`${BASE}/api/penny`, {
      headers: { "Content-Type": "application/json", Origin: BASE, Cookie: cookie },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    cookie = r.headers.getSetCookie()[0]?.split(";")[0] ?? cookie;
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    return r.json();
  };

  let view = await go();
  const began = Date.now();
  // two at the same moment ask for the same $20, which is the hard case: there are euros for one
  for (const text of CHATS[people === 2 ? 0 : n % CHATS.length]) view = await go({ do: "text", from: "leo", text, seen: view?.waiting?.id });
  while (view.moving) { await pause(500); view = await go(); }

  const paid = view.leo.filter((l) => l.kind === "money");
  const seconds = (Date.now() - began) / 1_000;
  const landed = paid.length > 0 && paid.every((l) => l.status === "landed");
  console.log(`${String(n + 1).padStart(3)}  ${landed ? "landed" : "FAILED"}  ${seconds.toFixed(1).padStart(5)} s  ${view.leo.at(-1).text}`);
  for (const l of paid) if (l.receipt) console.log(`     ${l.name.padEnd(5)} ${l.receipt}`);
  return { landed, seconds };
}

const began = Date.now();
const all = await Promise.allSettled(Array.from({ length: people }, (_, n) => visit(n)));
all.filter((a) => a.status === "rejected").forEach((a) => console.log("FAILED", a.reason.message));
const done = all.filter((a) => a.value?.landed).map((a) => a.value.seconds).sort((a, b) => a - b);
console.log(`\n${done.length} of ${people} landed in ${((Date.now() - began) / 1_000).toFixed(0)} s. Middle ${done[done.length >> 1]?.toFixed(1)} s, slowest ${done.at(-1)?.toFixed(1)} s.`);
process.exit(done.length === people ? 0 : 1);
