/* Turning notifications on and off, on this browser. */

export const canPush = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Apple only lets a site on the home screen send notifications. An iPad says it is a Mac, but a Mac has no touch. */
export function needsHomeScreen(): boolean {
  if (typeof window === "undefined") return false;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return apple && !(navigator as Navigator & { standalone?: boolean }).standalone && !window.matchMedia("(display-mode: standalone)").matches;
}

const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
/** Where this browser hears us, if it does. */
export const pushHere = async () => (canPush() ? (await current().catch(() => null))?.endpoint : undefined);
const tell = (what: "on" | "off", endpoint: string) =>
  fetch("/api/push", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ do: what, endpoint }) });

export async function pushState(): Promise<"on" | "off" | "never"> {
  if (!canPush()) return "off";
  if (Notification.permission === "denied") return "never";
  try { return Notification.permission === "granted" && (await current()) ? "on" : "off"; }
  catch { return "off"; }
}

const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const same = (a: ArrayBuffer | null, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

/** Call straight from a tap: a browser only asks for permission then. */
export async function pushOn(): Promise<boolean> {
  if (!canPush()) return false;
  try {
    // asked before anything is waited for, while the tap still counts
    if ((await Notification.requestPermission()) !== "granted") return false;
    await navigator.serviceWorker.register("/sw.js");
    const worker = await navigator.serviceWorker.ready;
    const res = await fetch("/api/push?key", { cache: "no-store" });
    if (!res.ok) return false;
    const key = bytes((await res.json()).key);
    let sub = await worker.pushManager.getSubscription();
    // one made for another key would never hear us
    if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
    sub ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    if ((await tell("on", sub.endpoint)).ok) return true;
    // we did not take it, so it is not on
    await sub.unsubscribe();
    return false;
  } catch {
    return false;
  }
}

export async function pushOff(): Promise<void> {
  if (!canPush()) return;
  try {
    const sub = await current();
    if (!sub) return;
    // the browser stops listening even if we cannot be reached, and the next knock then forgets it
    await tell("off", sub.endpoint).catch(() => {});
    await sub.unsubscribe();
  } catch {
    // nothing to turn off
  }
}
