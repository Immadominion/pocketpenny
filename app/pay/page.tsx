import type { Metadata } from "next";
import Pay from "@/components/pay/Pay";
import { oneAddress } from "@/lib/one-address";
import { SITE_NAME } from "@/lib/site";
import "../app/app.css";

// what a chat shows under the link. Who and how much is behind the #, and stays there
const title = `Pay me on ${SITE_NAME}`, description = "It takes a minute, and there's nothing to install.";
export const metadata: Metadata = {
  title,
  description,
  robots: { index: false },
  openGraph: { type: "website", url: "./", siteName: SITE_NAME, title, description },
  twitter: { card: "summary_large_image", title, description },
};

export default async function PayPage() {
  await oneAddress("/pay");
  return <Pay />;
}
