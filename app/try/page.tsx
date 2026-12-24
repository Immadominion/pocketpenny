import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import TryPenny from "@/components/try/TryPenny";
import { MEMBERS } from "@/lib/mode";
import { TRY_URL } from "@/lib/site";
import "../app/app.css";
import "./try.css";

export const metadata: Metadata = { title: "Try Penny" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default function TryPage() {
  if (MEMBERS) redirect(TRY_URL);
  return <TryPenny />;
}
