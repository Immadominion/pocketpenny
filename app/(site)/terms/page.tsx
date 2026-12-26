import type { Metadata } from "next";
import Paper, { Joel, type Part } from "@/components/landing/Paper";
import { SITE_NAME } from "@/lib/site";

const title = `Terms of ${SITE_NAME}`, description = "Short, so that you read them.";
export const metadata: Metadata = { title, description, openGraph: { url: "./", siteName: SITE_NAME, title, description, images: "/opengraph-image.jpg" }, twitter: { card: "summary_large_image", title, description, images: "/opengraph-image.jpg" } };

const PARTS: Part[] = [
  { h: "What this is", says: [
    <>{SITE_NAME} is an early app, run by one person: <Joel />. You get in by invitation, or with money somebody sent you.</>,
    "It is not a bank. No government scheme covers what you keep here.",
  ] },
  { h: "Your money", says: [
    "It is yours, in an account of your own. You can take it out whenever you like.",
    "Our server can send from that account up to your daily limit, and does so only on your yes. Anything more takes your face or finger.",
    "The dollars are digital dollars. Another company makes them, and it can freeze them.",
  ] },
  { h: "Your yes", says: [
    "Read who it goes to. Once a payment has landed, we can't bring it back.",
    "Money nobody has claimed yet can be called back. After 7 days it comes back by itself.",
    "Connect your X, and your posts that name Penny can pay: up to $20 a day, until you change that or turn it off.",
  ] },
  { h: "Your login and your key", says: [
    "Whoever can log in with an account you connected can see your money. So look after those accounts.",
    "Sending up to your daily limit takes your PIN. Tell it to nobody: we never ask you for it. After five wrong tries it is off, until you show your passkey and pick a new one.",
    "Anything bigger takes your passkey, and so does changing your PIN, your limit or how you log in. We never have it, and we can't make you a new one.",
    "With every passkey lost, your PIN still works up to your daily limit. If you say that they are lost, then 3 days later logging in is enough to send up to your daily limit. We tell your devices when that starts, and any of them can stop it. Anything above the limit, and taking money out, needs a passkey for good.",
  ] },
  { h: "Start small", says: ["This is new, and nobody from outside has checked it yet. Things can break. Put in only what you could stand to lose."] },
  { h: "What we ask of you", says: [
    "Be 18 or older. Use your own money. Don't break the law with it, and don't trick anybody.",
    "We can stop somebody who does.",
  ] },
  { h: "If something goes wrong", says: [
    <>Tell <Joel />, and we'll do what we can.</>,
    "As far as the law allows, we don't make up for money lost through mistakes, breakdowns or other companies.",
  ] },
];

export default function Terms() {
  return <Paper title="Terms" lead={description} changed="26 December 2026" look={{ face: "smile", metal: "copper" }} parts={PARTS} />;
}
