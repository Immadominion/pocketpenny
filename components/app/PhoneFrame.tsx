import type { ReactNode } from "react";

/** On a phone the app fills the screen. On a computer it sits in a phone, so
    it is the same app everywhere. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  return (
    <div className="phone-stage">
      <div className="phone-shell">
        <div className="phone-screen">
          <StatusBar />
          {children}
        </div>
      </div>
    </div>
  );
}

/** The strip at the top of a drawn phone. A real phone has its own. */
export function StatusBar() {
  return (
    <div aria-hidden className="phone-status">
      <span className="text-[17px] font-bold tracking-[-0.02em]">9:41</span>
      <span className="phone-island" />
      <StatusGlyphs />
    </div>
  );
}

function StatusGlyphs() {
  return (
    <svg width="78" height="14" viewBox="0 0 78 14" fill="currentColor">
      <rect x="0" y="8.5" width="3.4" height="4.5" rx="1" />
      <rect x="5" y="6" width="3.4" height="7" rx="1" />
      <rect x="10" y="3.4" width="3.4" height="9.6" rx="1" />
      <rect x="15" y="1" width="3.4" height="12" rx="1" />
      <path d="M34 3.6c2.2 0 4.2.9 5.7 2.3l1.3-1.4A10.2 10.2 0 0 0 34 1.700a10.200 10.200 0 0 0-7 2.800l1.300 1.400A8.300 8.300 0 0 1 34 3.600zm0 4c1.200 0 2.200.4 3 1.200l1.400-1.400a6.300 6.300 0 0 0-8.800 0L31 8.800c.8-.8 1.800-1.200 3-1.200zm0 3.200-1.700 1.100L34 13.600l1.700-1.700L34 10.800z" />
      <rect x="49.500" y="1.500" width="23" height="11" rx="3.400" fill="none" stroke="currentColor" strokeOpacity=".4" />
      <rect x="51" y="3" width="20" height="8" rx="2.100" />
      <path d="M74 5v4c.9-.3 1.500-1.100 1.500-2S74.900 5.300 74 5z" opacity=".5" />
    </svg>
  );
}
