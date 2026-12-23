/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.TELEGRAM_BOT_TOKEN) (await import("./lib/telegram/live")).startTelegram();
}
