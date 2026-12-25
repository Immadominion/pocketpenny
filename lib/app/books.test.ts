import assert from "node:assert/strict";
import { test } from "node:test";
import { sheetOf, spent } from "./books.ts";
import type { MoneyLine } from "./types.ts";

const line = (id: number, more: Partial<MoneyLine>): MoneyLine => ({ id, kind: "money", dir: "out", name: "Maya", cents: 1_000, status: "landed", at: Date.UTC(2026, 11, 25, 9, id), ...more });

test("a month adds up what really went out", () => {
  const { total, parts } = spent([
    line(1, { note: "lunch" }), line(2, { cents: 2_500, said: { words: "", tag: "rent", seconds: 0, wave: [] }, note: "lunch" }), line(3, { status: "failed", cents: 9_900 }),
    line(4, { status: "back", cents: 9_900 }), line(5, { dir: "in", cents: 9_900 }), line(6, { note: "dinner", status: "held" }), line(7, { coin: "EUR", cents: 0, eurCents: 500 }),
  ]);
  assert.equal(total, 4_500);
  assert.deepEqual(parts, [{ tag: "rent", cents: 2_500 }, { tag: "food", cents: 2_000 }]);
});
test("the file has every payment, and nothing in it can run", () => {
  const rows = sheetOf([line(2, { dir: "in", name: "=HYPERLINK(1)", eurCents: 935 }), line(1, { note: 'a "big", lunch', to: { app: "telegram", name: "leo_test" }, said: { words: "rent;=1+1", tag: "rent", seconds: 0, wave: [] } })]).split("\r\n");
  assert.equal(rows.length, 4);
  assert.equal(rows[1], '2026-12-25 09:01,"Maya","\'@leo_test",-10.00,USD,"a \'big\', lunch","rent,\'=1+1",rent,done,""');
  assert.equal(rows[2], `2026-12-25 09:02,"'=HYPERLINK(1)","",9.35,EUR,"","",other,done,""`);
});
test("however a spreadsheet cuts it, no note becomes a sum", () => {
  const bad = ['a;"=1+1;b', "a;\"\"=1+1", '"=1+1', "x|=1", "x\t=1", "x\r\n=1", "\n@SUM(1)", " -1+1", "a, =1+1", "\uFF1D1+1", "'\"=1", '";=1;"', "+1", "a;\u00A0=1"];
  for (const note of bad) {
    const row = sheetOf([line(1, { note })]).split("\r\n")[1];
    for (const cut of [",", ";", "|", "\t", " ;"]) for (const part of row.split(cut)) {
      // its own amount is the one thing that may start with a minus
      const read = part.replaceAll('"', "").trim();
      assert.ok(!/^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(read) || read === "-10.00", `${JSON.stringify(note)} cut at ${JSON.stringify(cut)}: ${part}`);
    }
  }
});
