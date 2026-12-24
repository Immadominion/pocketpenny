"use client";

import { forwardRef, useState, type FormEvent } from "react";
import { ArrowUpIcon } from "@/components/app/icons";

/** The one box you type in. */
export const Composer = forwardRef<HTMLInputElement, {
  placeholder: string;
  label: string;
  disabled?: boolean;
  onSend(text: string): void;
  value?: string;
  onValue?(v: string): void;
}>(function Composer({ placeholder, label, disabled, onSend, value, onValue }, box) {
  const [own, setOwn] = useState("");
  const text = value ?? own;
  const setText = onValue ?? setOwn;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || disabled) return;
    onSend(text.trim());
    setText("");
  };

  return (
    <form onSubmit={submit} className="app-box">
      <input
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        autoCapitalize="none"
        enterKeyHint="send"
        maxLength={200}
        className="h-full min-w-0 flex-1 bg-transparent pl-5 text-[17px] text-ink outline-none placeholder:text-ink/45"
      />
      <button
        type="submit"
        aria-label="Send"
        disabled={!text.trim() || disabled}
        className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-night text-white disabled:bg-mist disabled:text-ink/35"
      >
        <ArrowUpIcon className="h-5 w-5" />
      </button>
    </form>
  );
});
