/** Runs once when the server starts. */
export async function register() {
  // the imports have to sit inside this check: Next also builds this file for a runtime without Node's own modules
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    // payments the last server was in the middle of go on now, not when somebody visits
    (await import("./lib/demo/live")).demo();
    (await import("./lib/telegram/live")).startTelegram();
  }
}
