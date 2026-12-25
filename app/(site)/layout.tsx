import { Tagalong } from "@/components/landing/Tagalong";
import "../app/app.css";
import "./site.css";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<Tagalong /></>;
}
