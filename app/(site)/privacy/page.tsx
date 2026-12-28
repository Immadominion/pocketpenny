import type { Metadata } from "next";
import Paper, { Joel, type Part } from "@/components/landing/Paper";
import { SITE_NAME } from "@/lib/site";

const title = `Privacy at ${SITE_NAME}`, description = "What we keep about you, and who else sees it.";
export const metadata: Metadata = { title, description, openGraph: { url: "./", siteName: SITE_NAME, title, description, images: "/opengraph-image.jpg" }, twitter: { card: "summary_large_image", title, description, images: "/opengraph-image.jpg" } };

/* Every line is something the code does. When the code changes, this does too. */
const PARTS: Part[] = [
  { h: "What we keep", says: [
    "The name and character you pick, your friends here, and your settings.",
    "The usernames you connect, and the number each app has for you. With email, that is your email address.",
    "What you write to Penny, and what you paid, asked for and wrote down about it.",
    "Your voice notes. They are locked, and played to nobody but you.",
    "Your PIN, scrambled so that nobody can read it, us included.",
    "If you text Penny, your phone number, locked. If you turn on notifications, where to send them.",
    "If you log in and every seat is taken, that somebody did. Without your name, for 30 days.",
  ] },
  { h: "What we never get", says: [
    "Your face, your finger or your passkey. They stay with your device.",
    "Your passwords for other apps. You log in over there.",
    "Your contacts or your bank details. We don't ask for them.",
  ] },
  { h: "Logging in with another app", says: [
    "We ask that app who you are. Google tells us your email address and the number it has for you. The others tell us your username and your number there.",
    "We use it for two things: you can log in with it, and money sent to that username reaches you. We don't sell it, pass it on, or show ads with it.",
    "On X we also read the posts that name Penny, because a post can pay.",
  ] },
  { h: "Who else sees something", says: [
    "The person you pay or ask sees who it is from, the amount and your note.",
    "Every payment goes on a public record, for good. It shows amounts and account numbers, without your name or username. Somebody who has your account number can see what is in it.",
    "The companies that run our server, and the chat you use, carry what goes through them.",
    "Your browser turns your voice into words, and some browsers do that online.",
    "If the law orders us to hand something over, we have to.",
    "Nobody else. No ads and no trackers.",
  ] },
  { h: "Cookies", says: [
    "One keeps you logged in, for up to 180 days. A few short ones hold your place while you log in with another app.",
  ] },
  { h: "Getting it back, or gone", says: [
    <>We keep it for as long as you have an account. To get a copy, or have it deleted, write to <Joel />.</>,
    "Take your money out first. Nobody can delete what is on the public record.",
  ] },
  { h: "Your age", says: [`${SITE_NAME} is for people who are 18 or older.`] },
];

export default function Privacy() {
  return <Paper title="Privacy" lead={description} changed="26 December 2026" look={{ face: "smile", metal: "violet" }} parts={PARTS} />;
}
