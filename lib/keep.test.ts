import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const run = (file: string, code: string) =>
  spawnSync(process.execPath, ["--input-type=module", "-e", `import { onDisk } from ${JSON.stringify(import.meta.resolve("./keep.ts"))}; const k = onDisk(${JSON.stringify(file)}); ${code}`], { encoding: "utf8" });

test("what was put is still there after the process is killed, and a second server is turned away", () => {
  const dir = mkdtempSync(join(tmpdir(), "pennywise-")), file = join(dir, "deep", "pennywise.db");
  try {
    const killed = run(file, `k.put("chat", "a", { n: 1 }); k.put("chat", "a", { n: 2 }); k.put("chat", "b", { n: 3 }); k.drop("chat", "b"); process.kill(process.pid, "SIGKILL");`);
    assert.equal(killed.signal, "SIGKILL");
    assert.equal(run(file, `console.log(JSON.stringify([k.all("chat"), k.get("chat", "a"), k.get("chat", "b") ?? null]));`).stdout.trim(), '[[["a",{"n":2}]],{"n":2},null]');
    // only its owner may read it: it holds everyone's chats
    assert.equal(statSync(file).mode & 0o777, 0o600);
    const both = run(file, `
      const { spawnSync } = await import("node:child_process");
      const second = spawnSync(process.execPath, ["--input-type=module", "-e", ${JSON.stringify(`import { onDisk } from ${JSON.stringify(import.meta.resolve("./keep.ts"))}; onDisk(${JSON.stringify(file)});`)}], { encoding: "utf8" });
      console.log(second.status, /another Pocketpenny is using/.test(second.stderr));`);
    assert.equal(both.stdout.trim(), "1 true");
  } finally { rmSync(dir, { recursive: true }); }
});
