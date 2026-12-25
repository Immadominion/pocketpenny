import type { Metadata } from "next";
import Claim from "@/components/claim/Claim";
import { oneAddress } from "@/lib/one-address";
import { SITE_NAME } from "@/lib/site";
import "../app/app.css";

// what a chat shows under the link. It says nothing about who or how much: that is behind the #, and stays there
const title = "Somebody sent you money", description = "Sign in with your username and it's yours.";
export const metadata: Metadata = {
  title: `${title}. ${SITE_NAME}`,
  description,
  robots: { index: false },
  openGraph: { type: "website", url: "./", siteName: SITE_NAME, title, description },
  twitter: { card: "summary_large_image", title, description },
};

export default async function ClaimPage() {
  await oneAddress("/claim");
  return <Claim />;
}
