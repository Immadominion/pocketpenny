"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { Notice } from "@/components/app/Home";
import { StatusBar } from "@/components/app/PhoneFrame";
import { Composer } from "@/components/chat/Composer";
import { Face, type ChatApp } from "@/components/chat/Face";
import { Thread } from "@/components/chat/Thread";
import type { Line } from "@/lib/demo/demo";
import type { Text } from "@/lib/demo/usePenny";

/** One phone, open on a chat with Penny. Leo's is one chat app and Maya's is another. */
export function ChatPhone({
  name, photo, app, lines, ghost, unsent, busy, approve, ideas, placeholder, problem, banner, onSend, onResend, className = "",
}: {
  name: string;
  photo: string;
  app: ChatApp;
  lines: Line[];
  ghost: { text: string; key?: string } | null;
  unsent: Text[];
  busy: boolean;
  approve?: Parameters<typeof Thread>[0]["approve"];
  ideas: string[];
  placeholder: string;
  problem?: string | null;
  banner?: ReactNode;
  onSend(text: string): void;
  onResend(t: Text): void;
  className?: string;
}) {
  return (
    <section aria-label={`${name}'s phone`} className={`try-phone ${className}`} data-app={app}>
      <div className="try-screen">
        <StatusBar />
        <header className="try-head">
          <Face src="/brand/penny-tile.jpg" size={44} priority />
          <div className="min-w-0 flex-1 leading-tight">
            <h2 className="text-[18px] font-bold tracking-[-0.02em] text-night">Penny</h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-[14px] text-ink/60">
              <Image src={`/chat/${app}.svg`} alt="" width={15} height={15} className={app === "telegram" ? "rounded-full" : "rounded-[28%]"} />
              {app === "telegram" ? "Telegram" : "iMessage"}
            </p>
          </div>
          {/* on a phone the switch above already says whose this is */}
          <span className="hidden items-center gap-2 text-[15px] font-bold text-night min-[900px]:flex">
            {name}
            <Face src={photo} size={36} priority />
          </span>
        </header>
        <div className="try-body">
          {banner}
          <Thread
            className="pb-[172px] pt-5"
            lines={lines}
            ghost={ghost}
            unsent={unsent}
            onResend={onResend}
            typing={ghost != null}
            approve={approve}
            theirs={app === "telegram" ? "white" : "soft"}
          />
          <div className="app-dock">
            {problem && <Notice>{problem}</Notice>}
            <Composer placeholder={placeholder} label={`Text Penny as ${name}`} disabled={busy} ideas={ideas} onSend={onSend} />
          </div>
        </div>
      </div>
    </section>
  );
}
