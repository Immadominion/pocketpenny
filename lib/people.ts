/** Somebody who can be paid. */
export type Person = {
  id: string;
  /** what the one who pays them calls them */
  name: string;
  /** what lands when they are paid */
  currency: "USD" | "EUR";
};
