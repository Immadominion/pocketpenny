import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Home from "@/components/app/Home";
import { PhoneFrame } from "@/components/app/PhoneFrame";
import { REAL } from "@/lib/mode";
import { APP_URL, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = { title: SITE_NAME };

export default async function AppPage() {
  if (REAL) {
    // a passkey only works at the address it was made at, so there is one address. An invitation is behind the #, which browsers take along
    const h = await headers(), host = h.get("x-forwarded-host") ?? h.get("host");
    if (host !== new URL(SITE_URL).host) redirect(`${SITE_URL}${APP_URL}`);
  }
  return (
    <PhoneFrame>
      <Home />
    </PhoneFrame>
  );
}
