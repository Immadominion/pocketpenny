import type { Metadata } from "next";
import { Frame } from "@/components/app/Frame";
import { FirstWall } from "@/components/sky/FirstWall";
import { oneAddress } from "@/lib/one-address";
import { APP_URL, SITE_NAME } from "@/lib/site";
import "./app.css";

export const metadata: Metadata = { title: SITE_NAME };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await oneAddress(APP_URL);
  return <><FirstWall /><Frame>{children}</Frame></>;
}
