/** Somebody who can be paid. */
export type Person = {
  id: string;
  /** what the one who pays them calls them */
  name: string;
  /** what lands when they are paid */
  currency: "USD" | "EUR";
  /** They picked that name themselves, and could have picked anybody's. Nobody is paid by it until whoever pays says what they call them. */
  given?: true;
};
