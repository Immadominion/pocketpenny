import type { ReactNode } from "react";

/** What a page is called, over what is on it. */
export const PageName = ({ children, className = "" }: { children: ReactNode; className?: string }) => <h1 className={`font-display text-[40px] font-semibold leading-none tracking-[-0.03em] sm:text-[52px] ${className}`}>{children}</h1>;
