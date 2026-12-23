import type { Metadata, Viewport } from "next";
import TryPenny from "@/components/try/TryPenny";
import "../app/app.css";
import "./try.css";

export const metadata: Metadata = { title: "Try Penny" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default function TryPage() {
  return <TryPenny />;
}
