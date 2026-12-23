/** Runs once when the server starts. */
export async function register() {
  // the import has to sit inside this check: Next also builds this file for a runtime without Node's own modules
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.TELEGRAM_BOT_TOKEN && process.env.NEXT_PHASE !== "phase-production-build") (await import("./lib/telegram/live")).startTelegram();
  }
}
