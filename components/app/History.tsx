"use client";

import { useMemo, useState } from "react";
import type { MoneyLine } from "@/lib/app/types";
import { monthOf } from "@/lib/app/when";
import { sheetOf, spent } from "@/lib/app/books";
import { usd } from "@/lib/money";
import type { Tag } from "@/lib/looks";
import { Amount } from "./Money";
import { useHere, useMine } from "./Provider";
import { MoneyRow, nameOn } from "./Rows";
import { TAG_WORDS, Thing } from "./tags";
import { DownloadIcon, SearchIcon, XIcon } from "./icons";

const TINT: Record<Tag, string> = { food: "#FFB27A", rent: "#9CC7F0", ride: "#FFD66B", fun: "#F3A2BE", work: "#B9A5EC", gift: "#F59A8C", bills: "#8FD6B4", other: "#D3D4DA" };

export default function History() { return useHere().view ? <All /> : null; }
function All() {
  const { view, me } = useMine();
  const [find, setFind] = useState(""), [tag, setTag] = useState<Tag | null>(null);
  const money = useMemo(() => view.lines.filter((l): l is MoneyLine => l.kind === "money").reverse(), [view.lines]);
  const months = useMemo(() => {
    const word = find.trim().toLowerCase(), out: { name: string; lines: MoneyLine[] }[] = [];
    for (const l of money) {
      if (tag && spent.tag(l) !== tag) continue;
      if (word && ![nameOn(l), l.note, l.said?.words, me.people.find((p) => p.id === l.person)?.name, (l.cents / 100).toFixed(2)].some((s) => s?.toLowerCase().includes(word))) continue;
      const name = l.at ? monthOf(l.at) : "Before";
      if (out.at(-1)?.name === name) out.at(-1)!.lines.push(l); else out.push({ name, lines: [l] });
    }
    return out;
  }, [money, find, tag, me.people]);
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([sheetOf(money)], { type: "text/csv" }));
    a.download = "pocketpenny.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1_000);
  };
  if (!money.length) return (
    <main className="mx-auto grid max-w-[520px] justify-items-center gap-3 px-5 py-20 text-center">
      <img src="/things/mic.webp" alt="" width={84} height={84} />
      <h2 className="font-display text-[30px] font-semibold leading-tight tracking-[-0.02em]">Nothing yet</h2>
      <p className="max-w-[34ch] text-[17px] leading-snug text-ink/60">After you pay somebody, say what it was for. It all adds up here.</p>
    </main>
  );
  return (
    <main className="mx-auto w-full max-w-[784px] px-3 pb-24 pt-8">
      <div className="flex items-center gap-2 px-3">
        <label className="field flex min-w-0 flex-1 items-center gap-3 focus-within:shadow-[inset_0_0_0_1.5px_rgb(10_10_10/0.7)]">
          <SearchIcon className="h-5 w-5 shrink-0 text-ink/50" />
          <input value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a payment" placeholder="A name, or what you said" className="h-full min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        <button type="button" onClick={save} className="btn" data-kind="soft"><DownloadIcon /><span className="hidden sm:inline">For your books</span><span className="sr-only sm:hidden">A file for your books</span></button>
      </div>
      {tag && <button type="button" onClick={() => setTag(null)} className="press enter ml-3 mt-4 flex h-11 items-center gap-2 rounded-full bg-mist pl-2.5 pr-4 text-[16px] font-bold"><Thing tag={tag} size={26} />{TAG_WORDS[tag]}<XIcon className="ml-1 h-3.5 w-3.5 text-ink/50" /></button>}
      {months.map((m) => <Month key={m.name} name={m.name} lines={m.lines} onTag={setTag} />)}
      {!months.length && <p className="px-3 py-16 text-center text-[17px] text-ink/60">Nothing by that name.</p>}
    </main>
  );
}

/** What went out in a month, as one strip of what it was for. */
function Month({ name, lines, onTag }: { name: string; lines: MoneyLine[]; onTag(t: Tag): void }) {
  const { total, parts } = spent(lines), got = lines.filter((l) => l.dir === "in").reduce((n, l) => n + l.cents, 0);
  return (
    <section className="pt-12" aria-label={name}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 px-3">
        <h2 className="font-display text-[34px] font-semibold leading-none tracking-[-0.02em]">{name}</h2>
        <p className="text-[16px] text-ink/60">{total > 0 && <><Amount cents={total} className="text-[26px] text-ink" /> out</>}{total > 0 && got > 0 && ", "}{got > 0 && <><Amount cents={got} className="text-[26px] text-jade-600" /> in</>}</p>
      </div>
      {parts.length > 0 && (
        <div className="mt-8 flex gap-1 px-3">
          {parts.map(({ tag, cents }) => (
            <button key={tag} type="button" title={`${TAG_WORDS[tag]} ${usd(cents)}`} onClick={() => onTag(tag)} className="group relative h-[58px] min-w-[46px] text-left" style={{ flexGrow: cents, flexBasis: 0 }}>
              <Thing tag={tag} size={40} className="absolute left-1/2 top-0 z-[1] -translate-x-1/2 transition-transform duration-200 ease-out group-hover:-translate-y-1.5" />
              <span className="absolute inset-x-0 bottom-0 h-7 rounded-[10px]" style={{ background: TINT[tag] }} />
              <span className="absolute inset-x-0 top-full truncate pt-1.5 text-center text-[14px] font-bold tabular-nums">{usd(cents)}<span className="sr-only"> {TAG_WORDS[tag]}</span></span>
            </button>
          ))}
        </div>
      )}
      <ul className="mt-11">{lines.map((l) => <MoneyRow key={l.id} line={l} />)}</ul>
    </section>
  );
}
