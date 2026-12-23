import type { Metadata } from "next";
import Home from "@/components/app/Home";
import { PhoneFrame } from "@/components/app/PhoneFrame";

export const metadata: Metadata = { title: "Penny" };

export default function AppPage() {
  return (
    <PhoneFrame>
      <Home />
    </PhoneFrame>
  );
}
