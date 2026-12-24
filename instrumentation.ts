/** Runs once when the server starts. */
export async function register() {
  // the imports have to sit inside this check: Next also builds this file for a runtime without Node's own modules
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    // payments the last server was in the middle of go on now, not when somebody visits
    try {
      // by a name in a variable: written out, the build would put its own answer here
      const setting = "NEXT_PUBLIC_PENNY_MONEY";
      (await import("./lib/mode")).sameAsBuilt(process.env[setting]);
      const live = await import("./lib/demo/live");
      live.demo();
      live.startMembers();
    }
    catch (e) {
      // without its file Penny would only answer with errors. Stopping lets the host try again.
      console.error("penny:", e instanceof Error ? e.message : e);
      process.exit(1);
    }
    (await import("./lib/telegram/live")).startTelegram();
    (await import("./lib/imessage/live")).startIMessage();
  }
}
