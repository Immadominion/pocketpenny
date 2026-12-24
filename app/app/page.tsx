import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Home from "@/components/app/Home";
import { PhoneFrame } from "@/components/app/PhoneFrame";
import { REAL } from "@/lib/mode";
import { APP_URL, SITE_URL } from "@/lib/site";

export const metadata: Metadata = { title: "Penny" };

export default async function AppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (REAL) {
    // a passkey only works at the address it was made at, so there is one address
    const h = await headers(), host = h.get("x-forwarded-host") ?? h.get("host"), { from } = await searchParams;
    if (host !== new URL(SITE_URL).host) redirect(`${SITE_URL}${APP_URL}${typeof from === "string" ? `?from=${encodeURIComponent(from)}` : ""}`);
  }
  return (
    <PhoneFrame>
      <Home />
    </PhoneFrame>
  );
}
