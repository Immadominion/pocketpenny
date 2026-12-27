import type { Metadata } from "next";
import { Frame } from "@/components/app/Frame";
import { FirstInk } from "@/components/sky/FirstInk";
import { oneAddress } from "@/lib/one-address";
import { APP_URL, SITE_NAME } from "@/lib/site";
import "./app.css";

export const metadata: Metadata = { title: SITE_NAME };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await oneAddress(APP_URL);
  return <><FirstInk /><Frame>{children}</Frame></>;
}
