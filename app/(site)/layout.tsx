import RiveCursor from "@/components/landing/RiveCursor";
import ScrollSnap from "@/components/landing/ScrollSnap";
import ScrollTransitions from "@/components/landing/ScrollTransitions";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ScrollTransitions />
      <ScrollSnap />
      <RiveCursor />
    </>
  );
}
