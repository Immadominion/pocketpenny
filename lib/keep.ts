/* What Penny must not forget, in one file on disk: chats, accounts, and every
   payment that has been approved. Whatever is put here is on the disk when `put`
   returns, so the process can stop at any moment.

   The file stays locked while a server has it. Two servers on one file would
   both carry on with the same payments. */

import { closeSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { MODE, type Mode } from "./mode.ts";

export type Keep = {
  get<T>(kind: string, id: string): T | undefined;
  all<T>(kind: string): [id: string, value: T][];
  put(kind: string, id: string, value: object | number): void;
  drop(kind: string, id: string): void;
};

/** The folder for the file and the secret. A host that gives us a disk says where it is. */
export const HOME = process.env.PENNY_DATA?.trim() || process.env.RAILWAY_VOLUME_MOUNT_PATH || process.cwd();

export function onDisk(file: string): Keep {
  // asked for by name, so no bundler tries to pack it
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  mkdirSync(join(file, ".."), { recursive: true });
  closeSync(openSync(file, "a", 0o600));
  const db = new DatabaseSync(file, { timeout: 10_000 });
  try {
    db.exec(`
      PRAGMA locking_mode = EXCLUSIVE;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS kept (kind TEXT, id TEXT, value TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;
      COMMIT;`);
  } catch (e) {
    db.close();
    throw /locked|busy/i.test(String(e)) ? new Error(`another Penny is using ${file}. Only one can.`) : e;
  }
  const get = db.prepare("SELECT value FROM kept WHERE kind = ? AND id = ?");
  const all = db.prepare("SELECT id, value FROM kept WHERE kind = ?");
  const put = db.prepare("INSERT INTO kept VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value");
  const drop = db.prepare("DELETE FROM kept WHERE kind = ? AND id = ?");
  return {
    get: (kind, id) => { const row = get.get(kind, id); return row && JSON.parse(row.value as string); },
    all: (kind) => all.all(kind).map((row) => [row.id as string, JSON.parse(row.value as string)]),
    put: (kind, id, value) => void put.run(kind, id, JSON.stringify(value)),
    drop: (kind, id) => void drop.run(kind, id),
  };
}

/** Forgets when the process ends. For tests. */
export function inMemory(): Keep {
  const kinds = new Map<string, Map<string, string>>();
  const of = (kind: string) => kinds.get(kind) ?? kinds.set(kind, new Map()).get(kind)!;
  return {
    get: (kind, id) => { const v = of(kind).get(id); return v && JSON.parse(v); },
    all: (kind) => [...of(kind)].map(([id, v]) => [id, JSON.parse(v)]),
    put: (kind, id, value) => void of(kind).set(id, JSON.stringify(value)),
    drop: (kind, id) => void of(kind).delete(id),
  };
}

function openHome(): Keep {
  if (process.env.RAILWAY_ENVIRONMENT_ID && HOME === process.cwd())
    console.warn("penny: this service has no volume, so everything is forgotten on the next deploy. Add one, at any path.");
  const keep = onDisk(join(HOME, "penny.db"));
  sameMoney(keep, MODE);
  return keep;
}
/** A file belongs to one kind of money for good. A site that was built for another kind may not touch it. */
export function sameMoney(keep: Keep, mode: Mode) {
  const was = keep.get<{ money: Mode }>("mode", "money")?.money ?? (keep.all("chat").length || keep.all("payment").length ? "test" : undefined);
  if (was && was !== mode) throw new Error(`${join(HOME, "penny.db")} is for ${was} money, and this Penny is built for ${mode} money. Give her a folder of her own.`);
  if (!was) keep.put("mode", "money", { money: mode });
}
/** Opened when first needed, never while the site is being built, and once however many copies of this file there are. */
const store = globalThis as typeof globalThis & { __pennyKeep?: Keep };
export const keep = (): Keep => (store.__pennyKeep ??= openHome());
