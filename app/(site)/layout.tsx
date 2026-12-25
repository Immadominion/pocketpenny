import { Smooth } from "@/components/landing/Smooth";
import "../app/app.css";
import "./site.css";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<Smooth /></>;
}
