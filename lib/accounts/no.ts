/** Said to whoever asked, as it is. Told by name, because two parts of the server can each have their own copy of this file. */
export class No extends Error { name = "PennywiseNo"; }
export const isNo = (e: unknown): e is No => e instanceof Error && e.name === "PennywiseNo";
