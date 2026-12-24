/* What every Penny needs to send anything: patience, and a few accounts to send
   from. An account can have one transaction in the air at a time, so payments
   share a handful of them. */

import type { Keypair } from "@stellar/stellar-sdk";
import { keep } from "../keep.ts";
import { MEMBERS } from "../mode.ts";
import { keypair, pennySigner } from "./keys.ts";
import { net } from "./network.ts";
import { openBook, type Book } from "./once.ts";

export const channels = Array.from({ length: MEMBERS ? 3 : 5 }, (_, i) => keypair(`channel ${i}`));
/** Penny's own key. The accounts let it move so many dollars a day, and nothing else. */
export const penny = pennySigner(net.keyVerifier);

export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Keeps at it for as long as a bad line may last. Only for things that are safe to do twice. */
export async function retry<T>(what: string, seconds: number, fn: () => Promise<T>, isFinal: (e: unknown) => boolean = () => false): Promise<T> {
  const giveUp = Date.now() + seconds * 1_000;
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (isFinal(e) || Date.now() > giveUp) throw e;
      console.warn(`penny: ${what}, try ${i}: ${(e as Error).message}`);
      await pause(Math.min(1_000 * i, 5_000));
    }
  }
}

/** One at a time, in the order they came. */
export function queue() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = last.then(fn, fn);
    last = run.catch(() => {});
    return run;
  };
}

const waitingForChannel: ((k: Keypair) => void)[] = [];
let written: { book: Book; free: Keypair[] } | undefined;
/** The payments signed so far. Read once, before any channel is handed out: some may still be in use from before a restart. */
function lanes() {
  if (!written) {
    const book = openBook(keep()), busy = new Set(book.channels());
    written = { book, free: channels.filter((k) => !busy.has(k.publicKey())) };
  }
  return written;
}
export const book = () => lanes().book;
export const channelOf = (address: string) => channels.find((k) => k.publicKey() === address)!;

/** `held` is the channel a payment was using when the server stopped. It was kept back for it. */
export async function withChannel<T>(fn: (channel: Keypair) => Promise<T>, held?: string): Promise<T> {
  const { free } = lanes();
  const channel = (held ? channelOf(held) : free.shift()) ?? (await new Promise<Keypair>((r) => waitingForChannel.push(r)));
  try { return await fn(channel); }
  finally {
    const next = waitingForChannel.shift();
    if (next) next(channel); else free.push(channel);
  }
}
