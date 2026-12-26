/* Fetches Satoshi from Fontshare, straight from the people who make it.
   Its licence lets us serve these files on our own site, and does not let us pass them on in a
   repository, so they are not in ours: npm run fonts. Building and developing do it by themselves.

   --if-you-can: without a connection, go on with the system's letters instead of stopping. */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const FROM = "https://cdn.fontshare.com/wf/", TO = new URL("../public/fonts/", import.meta.url);
const FONTS = [
  ["Satoshi-Regular", "TTX2Z3BF3P6Y5BQT3IV2VNOK6FL22KUT/7QYRJOI3JIMYHGY6CH7SOIFRQLZOLNJ6/KFIAZD4RUMEZIYV6FQ3T3GP5PDBDB6JY", "50dca57f0b77918e0fb7dac998c3f5ef6b0c2a29657da97658a04f98ac532fc5"],
  ["Satoshi-Medium", "P2LQKHE6KA6ZP4AAGN72KDWMHH6ZH3TA/ZC32TK2P7FPS5GFTL46EU6KQJA24ZYDB/7AHDUZ4A7LFLVFUIFSARGIWCRQJHISQP", "af02a72246f53ad49c44a591921edbd39ec8258a03d8cc2e0532aa1e497e85b4"],
  ["Satoshi-Bold", "LAFFD4SDUCDVQEXFPDC7C53EQ4ZELWQI/PXCT3G6LO6ICM5I3NTYENYPWJAECAWDD/GHM6WVH6MILNYOOCXHXB5GTSGNTMGXZR", "353a7fbfb4475f0c31470a7449226006cb64211c71055ca9db860a8acdaa9f68"],
];
const right = (bytes, sum) => !!bytes && createHash("sha256").update(bytes).digest("hex") === sum;

async function fetchFont([name, path, sum]) {
  const file = new URL(`${name}.woff2`, TO);
  if (right(await readFile(file).catch(() => null), sum)) return false;
  const res = await fetch(`${FROM}${path}.woff2`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${name}: Fontshare answered ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!right(bytes, sum)) throw new Error(`${name}: this is not the file the site was made with`);
  await writeFile(file, bytes);
  return true;
}

await mkdir(TO, { recursive: true });
const done = await Promise.allSettled(FONTS.map(fetchFont));
const missing = done.filter((d) => d.status === "rejected"), came = done.filter((d) => d.value).length;
if (came) console.log(`pocketpenny: ${came} fonts fetched from Fontshare`);
for (const m of missing) console.error("pocketpenny:", m.reason.message);
if (missing.length) {
  const go = process.argv.includes("--if-you-can");
  console.error(go ? "pocketpenny: going on without them. Everything works, in the system's letters." : "pocketpenny: the fonts are not all here, so this stops.");
  if (!go) process.exit(1);
}
