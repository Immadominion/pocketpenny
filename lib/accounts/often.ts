/** Counts what somebody did lately, only in memory. Answers whether this is one too many. One that is does not count. */
export function often(most: number, within: number) {
  const all = new Map<string, number[]>();
  const count = (who: string, now = Date.now()): boolean => {
    // somebody who asks under many names must not push the others out, so only what is over goes
    if (all.size > 5_000) for (const [name, times] of all) if (now - times.at(-1)! >= within) all.delete(name);
    const lately = (all.get(who) ?? []).filter((t) => now - t < within);
    if (lately.length >= most) return true;
    all.set(who, [...lately, now]);
    return false;
  };
  /** Looks without counting, for what should only count once it worked. */
  const full = (who: string, now = Date.now()) => (all.get(who) ?? []).filter((t) => now - t < within).length >= most;
  return Object.assign(count, { full });
}
