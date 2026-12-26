import { REAL } from "@/lib/mode";
import { APP_URL, CHAT_URL, SITE_NAME } from "@/lib/site";

const LINKS = [["How it works", "#how-it-works"], ["Your card", "#card"], ["Your limit", "#limit"], ["Questions", "#faq"], ["Open the app", APP_URL], ["Privacy", "/privacy"], ["Terms", "/terms"], ...(CHAT_URL ? [[`${SITE_NAME} on Telegram`, CHAT_URL]] : [])];

/** `away` is for a page beside the front page, where the rooms are not. */
export default function Footer({ away = false }: { away?: boolean }) {
  return (
    <footer className="foot">
      <p className="big">{SITE_NAME}</p>
      <div>
        <ul>{LINKS.map(([l, href]) => <li key={l}><a href={away && href.startsWith("#") ? `/${href}` : href} className="site-link">{l}</a></li>)}</ul>
        <p>© {new Date().getFullYear()} {SITE_NAME}{REAL ? "" : ". Practice money, for now."}</p>
      </div>
    </footer>
  );
}
