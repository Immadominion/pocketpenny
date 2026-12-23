"use client";

import { forwardRef, useState, type FormEvent } from "react";
import { ArrowUpIcon } from "@/components/app/icons";

/** The one box you type in, with a few things worth trying above it. */
export const Composer = forwardRef<HTMLInputElement, {
  placeholder: string;
  label: string;
  disabled?: boolean;
  onSend(text: string): void;
  value?: string;
  onValue?(v: string): void;
  ideas?: string[];
}>(function Composer({ placeholder, label, disabled, onSend, value, onValue, ideas }, box) {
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
    <>
      {ideas && ideas.length > 0 && !text && (
        <ul className="no-scrollbar -mx-3.5 mb-1.5 flex gap-2 overflow-x-auto px-3.5 py-1">
          {ideas.map((idea) => (
            <li key={idea} className="shrink-0">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSend(idea)}
                className="press h-11 whitespace-nowrap rounded-full bg-white px-4 text-[15px] font-medium text-night shadow-[0_0_0_1px_rgb(10_10_10/0.08)] disabled:opacity-50"
              >
                {idea}
              </button>
            </li>
          ))}
        </ul>
      )}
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
    </>
  );
});
