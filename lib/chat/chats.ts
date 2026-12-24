/* A private chat with Penny, whichever app it is in. It starts as its own Leo,
   with an account of its own. With a code from the app it becomes that account
   instead, as Leo or as Maya.
   This only carries words across: what they mean, and whether money may move, is
   decided in lib/brain like everywhere else. What differs from one chat app to the
   next is in its Way: lib/telegram/bot.ts and lib/imessage/bot.ts.

   A yes that is typed counts only if the person typed it themselves, after the
   read-back it is for was in their chat, and only if that was the last thing Penny
   asked. Everything in a chat has a place, a number that goes up, and a yes belongs
   to the last read-back whose place is before its own.

   A code can come from somebody else, so it moves the chat only once they have been
   told what it does and have said the account is theirs. A plain yes never does. */

import { FORWARDED } from "../brain/brain.ts";
import { read } from "../brain/read.ts";
import { example, EXAMPLE, list } from "../brain/say.ts";
import { isBusy, START, type Demo, type Line } from "../demo/demo.ts";
import { codeIn, type Side } from "../demo/link.ts";
import type { Keep } from "../keep.ts";
import { eur, usd } from "../money.ts";
import { PEOPLE } from "../people.ts";

/** What goes under a text, where the app has something to press. */
export type Under = {
  ask?: "yes" | "mine"; link?: { text: string; url: string }; group?: boolean;
  /** how a payment ended, or that one came in. They have to hear that, late or not. */
  money?: boolean;
  /** it went once before and never arrived */
  again?: true;
};

/** One chat app. */
export type Way<Id extends string | number> = {
  via: "telegram" | "imessage";
  /** what people call it */
  app: string;
  /** what its accounts are filed under, before the chat's id */
  from: string;
  owns(id: string | number): id is Id;
  /** Puts a text in the chat and answers with its place there. */
  send(chat: Id, text: string, under?: Under): Promise<number>;
  /** A no that will not turn into a yes. After anything else the text is still owed.
      "hushed": they asked not to be texted. It is owed too, for when they text again. */
  final(e: unknown): boolean | "hushed";
  /** What a log may say about something that went wrong. */
  why(e: unknown): string;
  /** Rewrites a text that is already there. Without it, a payment is told once, when it has landed. */
  change?(chat: Id, place: number, text: string, under?: Under): Promise<unknown>;
  /** Takes away what is under a text. */
  clear?(chat: Id, place: number): Promise<unknown>;
  typing(chat: Id): Promise<unknown>;
  /** A last look before a typed answer counts for the read-back at `place`. */
  counts?(chat: Id, place: number, m: Said): Promise<boolean>;
  /** How somebody here says that an account is theirs, or not. Only where that is typed.
      "unsure" has the right words, with a question mark or a symbol that may mean something else. */
  mine?(text: string): boolean | "unsure" | undefined;
  isItYours: string;
  /** when they answer that with a plain yes, or not plainly */
  notByYes: string;
  /** the chat has no account anymore */
  forget?(chat: Id): void;
};

/** Something a person sent. */
export type Said = {
  place: number;
  /** when they sent it, in ms */
  at: number;
  text: string;
  name: string;
  /** typed by them, here and now: not a forward, not an edit */
  own: boolean;
  edited?: boolean;
  /** an order to Penny herself, like /new */
  does?: "start" | "new" | "help" | "unlink";
  /** what they were answering, when the app says */
  to?: string;
};

type MoneyLine = Extract<Line, { kind: "money" }>;
/** What is written down about a chat. Places matter: they say which payment a tap or a yes belongs to. */
export type Kept<Id, Who = unknown> = {
  id: Id;
  /** who this is, where the app says */
  who?: Who;
  /** the account this chat opened for itself */
  own?: string;
  /** the account it shows now, whose side of it, and the last line it was sent */
  at?: { session: string; side: Side; shown: number };
  /** payments still moving: the text that shows each, by line */
  money: Record<number, { message: number; text: string }>;
  /** which payment each read-back was about, by place */
  reads: Record<number, string>;
  /** the waiting payment, and the read-back that is for it now */
  asked?: { draft: string; buttons: number };
  /** the last code they sent, and the text that asks whether the account is theirs.
      It is kept once answered: a yes typed after it was not said to an older payment. */
  joining?: { code: string; message: number; open: boolean };
  /** when they last sent a wrong code */
  wrong: number[];
  /** the place of the newest thing Penny put here */
  last?: number;
};
export type Chat<Id, Who = unknown> = Kept<Id, Who> & {
  /** everything in a chat happens one after another, starting over included */
  work: Promise<void>;
  queued: number;
  /** when they last wrote, for counting how much */
  recent: number[];
  /** when Penny last said she was away, or to slow down */
  told: number;
};

/** a text older than this was sent while Penny was away */
export const LATE = 5 * 60_000;
const HOUR = 3_600_000;
/** texts and taps a minute from one person */
const A_MINUTE = 30;
const WRONG_CODES = 5;
/** until a text that got no answer is tried again */
const OWED = 20_000;
export const AWAY = "I was away for a bit. Say that again?";
const SLOW = "Slow down a little. Try me again in a minute.";
const BUSY = "A lot of people are trying me right now. Come back in a few minutes.";
const FIRST = "Wait for this one to land first.";
const NOBODY = "I don't know you yet. Ask a friend who has me for an invitation, open your account in the app, then text me from there.";
const NO_CODE = "That code doesn't work. It lasts ten minutes and works once. Get a new one in the app.";

const hello = (name: string) =>
  `Hi${name ? ` ${name}` : ""}. You have ${usd(START)} of test money. You can pay ${list(PEOPLE.map((p) => p.name))}. Like: send maya 20 for dinner.`;

/** `app` is where the app lives, once it has an address a phone can open. `kind` is what its chats are filed under. */
export function createChats<Id extends string | number, Who = unknown>(demo: Demo, keep: Keep, way: Way<Id>, { app, kind }: { app?: string; kind: string }) {
  type C = Chat<Id, Who>;
  const chats = new Map<Id, C>();
  const oops = (e: unknown) => console.error(`penny on ${way.via}:`, way.why(e));

  const live = (k: Kept<Id, Who>): C => ({ ...k, work: Promise.resolve(), queued: 0, recent: [], told: 0 });
  function chatOf(id: Id): C {
    let c = chats.get(id);
    if (!c) chats.set(id, c = live(keep.get<Kept<Id, Who>>(kind, `${id}`) ?? { id, money: {}, reads: {}, wrong: [] }));
    return c;
  }
  const save = ({ id, who, own, at, money, reads, asked, joining, wrong, last }: C) =>
    keep.put(kind, `${id}`, { id, who, own, at, money, reads, asked, joining, wrong, last } satisfies Kept<Id, Who>);

  /** Everything Penny says goes through here. */
  async function put(c: C, text: string, under?: Under): Promise<number> {
    return c.last = await way.send(c.id, text, under);
  }

  /** Forgets a chat that has no account anymore. One that is being asked about a code, or guessing at them, stays. */
  function gone(c: C): boolean {
    if (where(c)) return false;
    if (c.queued || c.wrong.some((t) => Date.now() - t < HOUR) || (c.joining?.open && demo.codeWorks(c.joining.code))) return true;
    chats.delete(c.id);
    keep.drop(kind, `${c.id}`);
    way.forget?.(c.id);
    return true;
  }

  /** The account this chat is on: the one it was linked to, or its own. */
  function where(c: C) {
    const linked = demo.linkedTo(c.id), own = demo.find(c.own);
    return linked ? { ...linked, linked: true } : own ? { s: own, side: "leo" as Side, linked: false } : undefined;
  }

  /** Points the chat at an account, from here on. Nothing from before can reach it: not a button, not a read-back. */
  function face(c: C, at: Pick<NonNullable<ReturnType<typeof where>>, "s" | "side">, shown = at.s.nextLine - 1) {
    c.at = { session: at.s.id, side: at.side, shown };
    Object.assign(c, { money: {}, reads: {}, asked: undefined });
  }

  /** Who can be paid from an account. Before there is one, only what a yes looks like matters. */
  const known = (s?: Parameters<Demo["peopleOf"]>[0]) => (s ? demo.peopleOf(s) : PEOPLE);

  /** A new account of its own. */
  function begin(c: C, greeting?: string) {
    const s = demo.open(`${way.from}${c.id}`, demo.find(c.own), { via: way.via, hello: greeting });
    c.own = s.id;
    face(c, { s, side: "leo" }, 0);
    return s;
  }

  /** One thing at a time in each chat, in the order it came. */
  function queue(chat: C, job: () => Promise<unknown>): Promise<void> {
    chat.queued++;
    chat.work = chat.work.then(job).then(() => {}, oops).then(() => save(chat)).catch(oops).finally(() => { chat.queued--; });
    return chat.work;
  }

  /** Whatever a person does here comes through this first. Settles once it has been dealt with. */
  function take(id: Id, job: (c: C) => Promise<unknown>): Promise<void> {
    tidy();
    const chat = chatOf(id), now = Date.now();
    chat.recent = [...chat.recent.filter((t) => now - t < 60_000), now].slice(-A_MINUTE - 1);
    if (chat.recent.length > A_MINUTE || chat.queued > 60) return once(chat, SLOW).catch(() => {});
    return queue(chat, async () => {
      try { await job(chat); }
      catch (e) {
        if (!isBusy(e)) throw e;
        await once(chat, where(chat) ? SLOW : BUSY);
      }
    });
  }

  // ---------- what Penny says ----------

  /** Follows the app when the account under this chat was started over, or taken away. */
  async function follow(c: C) {
    const at = where(c);
    if (c.at && (at?.s.id !== c.at.session || at.side !== c.at.side)) {
      const before = c.asked, was = c.at;
      if (at) face(c, at); else Object.assign(c, { at: undefined, money: {}, reads: {}, asked: undefined });
      await takeButtons(c.id, before);
      if (at?.linked && at.side === "leo") await put(c, `You started over in the app. You have ${usd(at.s.account.balance)}.`);
      else if (was.session !== c.own) await put(c, "This chat isn't on that account anymore.");
    } else if (at && !c.at) face(c, at);
    return at;
  }

  /** Without an answer the text is still owed, so this stops here and starts again from the same line. */
  async function owing(c: C, job: () => Promise<unknown>) {
    try { await job(); }
    catch (e) {
      const no = way.final(e);
      if (!no) setTimeout(() => void queue(c, () => show(c)), OWED).unref();
      if (no !== true) throw e;
      oops(e);
    }
  }

  async function show(c: C) {
    const at = await follow(c);
    if (!at) return;
    const { s, side } = at, here = c.at!;
    for (const line of [...s[side]]) {
      if (line.id <= here.shown) continue;
      await owing(c, () => tell(c, line, side === "leo" ? s.account.draft : null));
      here.shown = line.id;
      save(c);
    }
    if (c.asked && c.asked.draft !== s.account.draft?.id) { await takeButtons(c.id, c.asked); c.asked = undefined; }
    for (const line of s[side]) {
      const was = c.money[line.id];
      if (!was || line.kind !== "money") continue;
      const text = sending(line), over = isOver(line);
      if (way.change ? text !== was.text : line.status === "landed")
        await owing(c, () => (way.change ? way.change(c.id, was.message, text, receipt(line)) : put(c, text, { ...receipt(line), money: true })));
      if (over) delete c.money[line.id]; else was.text = text;
      save(c);
    }
  }

  /** Puts one new line in the chat. Money shows up wherever it was sent from. Words stay in the chat they were said in. */
  async function tell(c: C, line: Line, draft: { id: string; needs: "yes" | "face" } | null) {
    if (line.kind === "money") {
      // it could never be rewritten, so it waits until there is only one thing left to say
      if (!way.change && line.dir === "out") { c.money[line.id] = { text: "", message: 0 }; return; }
      // it can land while this is being sent, and then what was sent still has to change
      const over = isOver(line), text = sending(line), message = await put(c, text, { ...receipt(line), money: true });
      if (!over) c.money[line.id] = { text, message };
      return;
    }
    if (line.from !== "penny" || line.via !== way.via) return;
    const about = line.asks && line.asks === draft?.id ? line.asks : undefined;
    // a face can only be asked for in the app
    if (about && draft?.needs === "face")
      return void await put(c, `${line.text}${app ? "" : " Face ID is in the app."}`, app ? { link: { text: "Use Face ID", url: app } } : undefined);
    const place = await put(c, line.text, about ? { ask: "yes" } : line.hello ? { group: true } : undefined);
    if (!about) return;
    c.reads[place] = about;
    for (const old of Object.keys(c.reads).slice(0, -20)) delete c.reads[Number(old)];
    await takeButtons(c.id, c.asked);
    c.asked = { draft: about, buttons: place };
  }

  /** Yes only ever sits under the newest read-back. Even if this fails, an old one does nothing. */
  const takeButtons = async (chat: Id, asked?: { buttons: number }) => {
    if (asked) await way.clear?.(chat, asked.buttons).catch(() => {});
  };

  const isOver = (l: MoneyLine) => l.status === "landed" || l.status === "failed";
  function sending(l: MoneyLine): string {
    const note = l.note ? ` for ${l.note}` : "", much = l.coin ? eur(l.eurCents!) : usd(l.cents), what = `${much} to ${l.name}${note}`;
    if (l.outside) return `${l.eurCents != null ? eur(l.eurCents) : usd(l.cents)} came in.`;
    if (l.dir === "in") return `${l.name} sent you ${l.eurCents != null ? eur(l.eurCents) : usd(l.cents)}${note}.`;
    if (l.status === "landed") return `You sent ${l.name} ${much}${note}.${l.eurCents != null && !l.coin ? ` ${l.name} got ${eur(l.eurCents)}.` : ""}`;
    if (l.status === "failed") return `Not sent: ${what}.`;
    return `${l.status === "unsure" ? "Still on its way" : "Sending"}: ${what}.`;
  }
  const receipt = (l: MoneyLine): Under | undefined => (l.status === "landed" && l.receipt ? { link: { text: "Receipt", url: l.receipt } } : undefined);

  /** Says it at most once a minute. */
  async function once(c: C, line: string) {
    if (Date.now() - c.told < 60_000) return;
    c.told = Date.now();
    await put(c, line);
  }

  /** A text turned out never to have arrived. It goes again if it is still the newest one here.
      After anything newer an old question would only be answered by mistake, so then only news about money goes.
      Answers with whether that is settled, or why not yet. */
  async function lost(id: Id, place: number, text: string, money = false): Promise<boolean | "hushed"> {
    const c = chatOf(id);
    let settled: boolean | "hushed" = true;
    await queue(c, async () => {
      const about = c.reads[place], code = c.joining?.message === place;
      if ((c.last !== place && !money) || (about && c.asked?.buttons !== place) || (code && !c.joining!.open)) return;
      try {
        const now = await put(c, text, { again: true, money });
        if (about) { delete c.reads[place]; c.reads[now] = about; c.asked = { draft: about, buttons: now }; }
        if (code) c.joining!.message = now;
      } catch (e) { settled = way.final(e); throw e; }
    });
    return settled;
  }

  // ---------- what people say ----------

  async function hear(c: C, m: Said) {
    const { text, own } = m;
    // sent while Penny was off: nobody expects it to count now
    if (!m.edited && Date.now() - m.at > LATE) return once(c, AWAY);
    const code = own && codeIn(text.replace(/^\/start\s+/i, ""));
    if (code) return join(c, code);
    // what was on their screen when they typed this: the newest read-back, and whether a code was asked about after it
    const readBack = Math.max(0, ...Object.keys(c.reads).map(Number).filter((place) => place < m.place));
    const aboutCode = !!c.joining && c.joining.message > readBack;
    if (own && aboutCode && c.joining!.open) {
      const says = c.joining!.message < m.place ? way.mine?.(text) : undefined;
      // a question that never got to them was not answered, so it is asked again
      if (says === true) return !way.counts || await way.counts(c.id, c.joining!.message, m) ? joined(c, true, m.name) : join(c, c.joining!.code);
      if (demo.codeWorks(c.joining!.code)) {
        if (says === false) return joined(c, false, m.name);
        if (says === "unsure" || (text.length <= 300 && read(text, known(where(c)?.s)).answer)) return void await put(c, way.notByYes);
      }
    }

    let at = await follow(c);
    if (!at && demo.byInvitation) return void await put(c, NOBODY, app ? { link: { text: "Open Penny", url: app } } : undefined);
    const again = own && m.does === "new";
    if (own && at?.linked && m.does === "unlink") {
      // they still have to hear how it ended
      if (at.side === "leo" && demo.moving(at.s)) return demo.other(at.s, FIRST, at.side, way.via);
      return demo.unlink(at.s, at.side);
    }
    let over = !!at && again && !at.linked && !demo.moving(at.s);
    if (at && over) {
      // whatever happened in this chat is told before it is left behind, and a friend's payment may have set off to it meanwhile
      do await show(c); while (c.at?.session === at.s.id && (at.s.leo.at(-1)?.id ?? 0) > c.at.shown);
      over = !demo.moving(at.s);
    }
    if (!at || over) {
      const before = c.asked, greet = own && (m.does === "start" || again);
      at = { s: begin(c, greet ? hello(m.name) : undefined), side: "leo", linked: false };
      await takeButtons(c.id, before);
      if (greet) return;
    }
    const { s, side, linked } = at, say = (line: string) => demo.other(s, line, side, way.via);
    if (m.edited) return say("I don't read edits. Text me again.");
    if (!own) return say(FORWARDED);
    if (!text) return say("I only read texts.");
    if (text.length > 300) return say("That's a lot. Just tell me who and how much.");
    if (again && !demo.byInvitation) return say(linked ? "Start over in the app, and this chat comes along." : FIRST);
    if (m.does === "unlink") return say("This chat isn't linked to the app.");
    if (m.does) return say(side === "leo" ? (demo.byInvitation ? example(known(s)) : EXAMPLE) : "I'll text you when money lands.");
    void way.typing(c.id).catch(() => {});
    // a yes is to the last thing Penny asked. If that was not this payment, it is read back again.
    const about = aboutCode ? undefined : c.reads[readBack];
    const counts = !!about && (!way.counts || !read(text, known(s)).answer || await way.counts(c.id, readBack, m));
    // that took a moment, and the app can start the account over in one
    if (where(c)?.s !== s) return void await follow(c);
    await demo.text(s, side, text, (draft) => counts && draft === about, { via: way.via });
  }

  /** A code from the app. It is only asked about here: `joined` puts the chat on that account. */
  async function join(c: C, code: string) {
    await follow(c);
    const now = Date.now();
    c.wrong = c.wrong.filter((t) => now - t < HOUR);
    if (c.wrong.length >= WRONG_CODES) return void await put(c, "That's too many tries. Give it an hour.");
    if (!demo.codeWorks(code)) {
      c.wrong.push(now);
      return void await put(c, NO_CODE);
    }
    const before = c.joining;
    const message = await put(c, `This puts an app account in this chat. Whoever has that app sees what you text here. ${way.isItYours}`, { ask: "mine" });
    c.joining = { code, message, open: true };
    if (before?.open) await takeButtons(c.id, { buttons: before.message });
  }

  async function joined(c: C, mine: boolean, name: string) {
    const { code, message } = c.joining!, at = await follow(c);
    // they still have to hear how it ended
    if (mine && at && !at.linked && demo.moving(at.s)) return void await put(c, FIRST);
    c.joining!.open = false;
    await takeButtons(c.id, { buttons: message });
    if (!mine) return void await put(c, "Okay, nothing changed.");
    const before = c.asked, on = demo.link(code, c.id, name || way.app, way.app);
    if (!on) return void await put(c, NO_CODE);
    face(c, on);
    save(c);
    await takeButtons(c.id, before);
    await put(c, on.side === "leo"
      ? `Linked. You have ${usd(on.s.account.balance)}, the same money as in the app.`
      : "Linked. You're Maya now. I'll text you when money lands.");
  }

  function tidy() {
    if (chats.size < 500) return;
    for (const [id, c] of chats) if (!c.queued && Date.now() - (c.recent.at(-1) ?? 0) > HOUR) chats.delete(id);
  }

  // ---------- whatever changes on an account, its chats hear of it ----------

  demo.watch((s) => {
    const on = new Set([s.linked.leo?.chat, s.linked.maya?.chat].filter((id) => id != null && way.owns(id)) as Id[]);
    // a chat that has been quiet may not be in memory, and can still be paid
    const own = s.from?.startsWith(way.from) ? keep.get<Kept<Id, Who>>(kind, s.from.slice(way.from.length)) : undefined;
    if (own?.at?.session === s.id) on.add(own.id);
    for (const c of chats.values()) if (c.at?.session === s.id) on.add(c.id);
    for (const id of on) { const c = chatOf(id); void queue(c, () => show(c)); }
  });

  return {
    chatOf, where, queue, take, begin, follow, hear, joined, once, lost, gone,
    has: (id: Id) => chats.has(id) || keep.get(kind, `${id}`) != null,
    /** After a restart: says what happened while nobody could. */
    wake(each: (c: C) => void = () => {}) {
      for (const [, k] of keep.all<Kept<Id, Who>>(kind)) {
        const c = live(k);
        each(c);
        if (gone(c)) continue;
        chats.set(c.id, c);
        void queue(c, () => show(c));
      }
    },
    /** For tests. */
    busy: () => [...chats.values()].some((c) => c.queued || (where(c) && demo.moving(where(c)!.s))),
  };
}
