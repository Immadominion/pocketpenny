import { keep } from "../keep.ts";
import { nameless } from "../pay/keys.ts";
import { SITE_URL } from "../site.ts";
import { createNews, type News } from "./news.ts";
import { createPush, type Push } from "./push.ts";
import { createVapid, pushSecret, type Vapid } from "./vapid.ts";

/** One for the whole process, so that knocks close together are one, wherever they were asked for. */
const store = globalThis as typeof globalThis & { __vapid?: Vapid; __push?: Push; __news?: News };
// a push service wants an https address, and your own machine has none
export const vapid = () => (store.__vapid ??= createVapid(pushSecret(nameless), SITE_URL.replace(/^http:/, "https:")));
export const push = () => (store.__push ??= createPush(keep(), vapid()));
export const news = () => (store.__news ??= createNews(keep()));
