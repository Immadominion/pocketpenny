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

/** Less than a dollar, counted in pennies: "1 penny", "5 pennies". There are 100 in a dollar. */
export const pennies = (c: Cents) => (c > 0 && c < 100 ? `${c} ${c === 1 ? "penny" : "pennies"}` : "");
/** 5¢ where there is little room, and $5 from a dollar on. */
export const short = (c: Cents) => (c < 100 ? `${c}¢` : usd(c));

/** Euros a dollar amount lands as, rounded down so we never promise too much.
    The rate is in millionths of a euro per dollar. */
export const toEurCents = (cents: Cents, rateMicros: number): Cents =>
  Math.floor((cents * rateMicros) / 1_000_000);
