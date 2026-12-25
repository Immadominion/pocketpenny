/* Adding up what went out, and a file of it for somebody's books. */

import { shown } from "../handles.ts";
import { tagOf, type Tag } from "../looks.ts";
import type { Cents } from "../money.ts";
import type { MoneyLine } from "./types.ts";

const dead = (l: MoneyLine) => l.status === "failed" || l.status === "back";
/** What went out, and for what, the most first. Money that never left, or came back, is not in it. */
export function spent(lines: MoneyLine[]): { total: Cents; parts: { tag: Tag; cents: Cents }[] } {
  const by = new Map<Tag, Cents>();
  for (const l of lines) if (l.dir === "out" && !dead(l)) by.set(spent.tag(l), (by.get(spent.tag(l)) ?? 0) + l.cents);
  const parts = [...by].map(([tag, cents]) => ({ tag, cents })).filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents);
  return { total: parts.reduce((n, p) => n + p.cents, 0), parts };
}
spent.tag = (l: MoneyLine): Tag => l.said?.tag ?? tagOf(l.note ?? "");

/** A cell. One that starts like a sum would be run by a spreadsheet, and the words are sometimes somebody else's.
    Half the world's spreadsheets cut at another mark than a comma, and read quotes their own way.
    So the words keep no mark that cuts and no quote of that kind, and what still starts like a sum is marked as text. */
const cell = (s: string) => `"${s.replace(/[;|]/g, ",").replace(/\s+/g, " ").replaceAll('"', "'").replace(/(^|,)( ?)(?=[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/g, "$1$2'")}"`;
const STATE: Record<MoneyLine["status"], string> = { going: "on its way", unsure: "on its way", landed: "done", failed: "did not go through", held: "waiting to be claimed", back: "came back" };
/** One row for each payment, oldest first. Money out is under zero. */
export function sheetOf(lines: MoneyLine[]): string {
  const rows = [...lines].sort((a, b) => a.id - b.id).map((l) => [
    l.at ? new Date(l.at).toISOString().slice(0, 16).replace("T", " ") : "", cell(l.outside ? "Added" : l.name), cell(l.to ? shown(l.to) : ""),
    `${l.dir === "out" ? "-" : ""}${((l.coin || l.dir === "in") && l.eurCents != null ? l.eurCents / 100 : l.cents / 100).toFixed(2)}`, (l.coin || l.dir === "in") && l.eurCents != null ? "EUR" : "USD",
    cell(l.note ?? ""), cell(l.said?.words ?? ""), spent.tag(l), STATE[l.status], cell(l.receipt ?? ""),
  ].join(","));
  return `\uFEFF${["When (UTC),Who,Username,Amount,Money,For,What you said,Label,How it ended,Receipt", ...rows].join("\r\n")}\r\n`;
}
