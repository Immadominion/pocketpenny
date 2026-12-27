/** Money is always whole cents. Nothing here adds or compares floats. */
export type Cents = number;

const fmt = (cents: Cents, sign: string, forceCents: boolean) => {
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString("en-US");
  const rest = String(abs % 100).padStart(2, "0");
  return `${sign}${whole}${forceCents || abs % 100 ? `.${rest}` : ""}`;
};

/** $20, $14.50: how a person writes it. */
export const usd = (c: Cents) => fmt(c, "$", false);
/** $482.10: always two decimals, for the balance. */
export const usdExact = (c: Cents) => fmt(c, "$", true);
export const eurExact = (c: Cents) => fmt(c, "€", true);
export const eur = (c: Cents) => fmt(c, "€", c % 100 !== 0);

/** Pennies are what everybody here counts in, and 100 of them are a dollar. "200", for next to the sign. */
export const count = (c: Cents) => Math.abs(c).toLocaleString("en-US");
/** "1 penny", "200 pennies": in a sentence. */
export const pennies = (c: Cents) => `${count(c)} ${Math.abs(c) === 1 ? "penny" : "pennies"}`;
/** "200 pennies ($2)": where somebody decides something, or has never seen a penny of ours. */
export const both = (c: Cents) => (Math.abs(c) < 100 ? pennies(c) : `${pennies(c)} (${usd(c)})`);
export const are = (c: Cents) => (c === 1 ? "is" : "are");

/** Euros a dollar amount lands as, rounded down so we never promise too much.
    The rate is in millionths of a euro per dollar. */
export const toEurCents = (cents: Cents, rateMicros: number): Cents =>
  Math.floor((cents * rateMicros) / 1_000_000);
