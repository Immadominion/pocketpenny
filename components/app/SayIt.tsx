"use client";

import { useEffect, useRef, useState } from "react";
import type { MoneyLine } from "@/lib/app/types";
import { TAGS, tagOf, type Tag } from "@/lib/looks";
import { useMine } from "./Provider";
import { TAG_WORDS, Thing } from "./tags";
import { Wave } from "./Wave";
import { CheckIcon, MicIcon, PauseIcon, PlayIcon, XIcon } from "./icons";

const MOST = 30, BARS = 40;
const clock = (s: number) => `0:${String(Math.min(59, Math.round(s))).padStart(2, "0")}`;

type Listener = { continuous: boolean; interimResults: boolean; lang: string; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; start(): void; stop(): void };
/** The browser turns speech into words, where it can. Where it cannot, they type them. */
const listener = (): Listener | null => {
  const W = window as unknown as { SpeechRecognition?: new () => Listener; webkitSpeechRecognition?: new () => Listener }, Made = W.SpeechRecognition ?? W.webkitSpeechRecognition;
  return Made ? new Made() : null;
};
const squeeze = (all: number[], n: number) => Array.from({ length: n }, (_, i) => {
  const a = Math.floor((i * all.length) / n), part = all.slice(a, Math.max(a + 1, Math.floor(((i + 1) * all.length) / n)));
  return Math.round(Math.max(0, ...part) * 100) / 100;
});

/** Plays back what they said about a payment. */
export function PlaySaid({ line, className = "" }: { line: MoneyLine; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const sound = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => sound.current?.pause(), []);
  if (!line.said?.voice) return null;
  const { seconds, wave } = line.said;
  const toggle = () => {
    const a = (sound.current ??= new Audio(`/api/voice?line=${line.id}`));
    if (at != null) { a.pause(); return setAt(null); }
    a.currentTime = 0;
    a.ontimeupdate = () => setAt(a.currentTime);
    a.onended = () => setAt(null);
    setAt(0);
    void a.play().catch(() => setAt(null));
  };
  return (
    <button type="button" onClick={toggle} aria-label={at != null ? "Stop" : "Listen"} className={`press flex h-9 items-center gap-2 rounded-full bg-mist pl-2.5 pr-3.5 text-night ${className}`}>
      {at != null ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
      <Wave wave={wave.filter((_, i) => i % 2 === 0)} past={at != null ? at / Math.max(1, seconds) : 1} className="!h-5 w-[92px]" />
      <span className="text-[13px] font-bold tabular-nums text-ink/60">{clock(at ?? seconds)}</span>
    </button>
  );
}

/** "What was it for?" Say it or type it. What is said is kept as soon as they stop. */
export function SayIt({ line, autoFocus }: { line: MoneyLine; autoFocus?: boolean }) {
  const { say } = useMine();
  const said = line.said;
  const [words, setWords] = useState(said?.words ?? "");
  const [tag, setTag] = useState<Tag | null>(said?.tag ?? null);
  const [on, setOn] = useState(false), [left, setLeft] = useState(0), [levels, setLevels] = useState<number[]>([]);
  const [deaf, setDeaf] = useState(false), [picking, setPicking] = useState(false);
  const stop = useRef<((keep: boolean) => void) | null>(null);
  const saved = useRef(said?.words ?? "");
  /** the browser can take a while to hand over the microphone. By then they may have gone, and then nobody is listening */
  const here = useRef(true), asking = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; stop.current?.(false); }; }, []);

  const keep = (more: { words?: string; tag?: Tag; seconds?: number; wave?: number[] }, sound?: Blob) => {
    const w = (more.words ?? words).trim(), t = more.tag ?? tag ?? tagOf(`${w} ${line.note ?? ""}`);
    saved.current = w;
    setTag(t);
    void say(line, { words: w, tag: t, seconds: more.seconds ?? said?.seconds ?? 0, wave: more.wave ?? said?.wave ?? [] }, sound);
  };

  const record = async () => {
    if (asking.current || stop.current) return;
    asking.current = true;
    let mic: MediaStream;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { return setDeaf(true); } finally { asking.current = false; }
    if (!here.current) return mic.getTracks().forEach((t) => t.stop());
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
    const tape = new MediaRecorder(mic, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 }), parts: Blob[] = [], all: number[] = [], began = Date.now();
    const room = new AudioContext(), ear = room.createAnalyser(), buf = new Uint8Array(1_024);
    ear.fftSize = 1_024;
    room.createMediaStreamSource(mic).connect(ear);
    let heard = "";
    const ears = listener();
    if (ears) {
      ears.continuous = true; ears.interimResults = true; ears.lang = navigator.language;
      ears.onresult = (e) => { heard = Array.from(e.results, (r) => r[0].transcript).join(" ").replace(/\s+/g, " ").trim().slice(0, 200); setWords(heard); };
      ears.onerror = () => {};
      try { ears.start(); } catch { /* it is only words */ }
    }
    const beat = window.setInterval(() => {
      ear.getByteTimeDomainData(buf);
      const loud = Math.sqrt(buf.reduce((n, v) => n + (v - 128) ** 2, 0) / buf.length) / 128;
      all.push(Math.min(1, loud * 5.5));
      setLevels(all.slice(-BARS));
      const s = (Date.now() - began) / 1_000;
      setLeft(s);
      if (s >= MOST) stop.current?.(true);
    }, 90);
    stop.current = (ok) => {
      stop.current = null;
      clearInterval(beat);
      try { ears?.stop(); } catch { /* it had stopped */ }
      tape.onstop = () => {
        mic.getTracks().forEach((t) => t.stop());
        void room.close();
        if (!ok) return setWords(saved.current);
        const seconds = Math.max(1, Math.round((Date.now() - began) / 1_000));
        // the last words come a moment after the last sound
        window.setTimeout(() => keep({ words: heard, tag: tagOf(`${heard} ${line.note ?? ""}`), seconds, wave: squeeze(all, BARS) }, new Blob(parts, { type: tape.mimeType })), ears ? 500 : 0);
      };
      tape.stop();
      setOn(false);
      setLevels([]);
    };
    tape.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    tape.start();
    setWords("");
    setOn(true);
  };

  if (on) return (
    <div className="enter flex min-h-[64px] items-center gap-3 rounded-[24px] bg-night py-2.5 pl-3 pr-2.5 text-white">
      <button type="button" aria-label="Never mind" onClick={() => stop.current?.(false)} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10"><XIcon /></button>
      <div className="min-w-0 flex-1">
        <span className="flex items-center gap-2.5"><i className="rec" /><Wave wave={[...Array(Math.max(0, BARS - levels.length)).fill(0), ...levels]} className="flex-1 justify-between" /><span className="text-[14px] font-bold tabular-nums">{clock(left)}</span></span>
        {words ? <p className="truncate text-[15px] text-white/70">{words}</p> : listener() && <p className="text-[13px] leading-tight text-white/60">Your browser writes it down. Some do that online.</p>}
      </div>
      <button type="button" aria-label="Keep it" onClick={() => stop.current?.(true)} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-night"><CheckIcon /></button>
    </div>
  );

  return (
    <div className="rounded-[24px] bg-mist p-2.5">
      <div className="flex items-center gap-3">
        {!deaf && <button type="button" aria-label="Say what it was for" onClick={record} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-night text-white"><MicIcon /></button>}
        <input
          value={words}
          autoFocus={autoFocus}
          maxLength={200}
          aria-label="What it was for"
          placeholder={deaf ? "No microphone here. Type it." : line.note ? "Anything to add?" : "What was it for? Say it."}
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          onBlur={() => { if (words.trim() !== saved.current) keep({ tag: tagOf(`${words} ${line.note ?? ""}`) }); }}
          className={`h-11 min-w-0 flex-1 bg-transparent text-[17px] font-medium outline-none ${deaf ? "pl-3" : ""}`}
        />
        <button type="button" aria-label={tag ? `It is under ${TAG_WORDS[tag]}` : "Pick a label"} aria-expanded={picking} onClick={() => setPicking(!picking)} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white">
          <Thing key={tag ?? tagOf(`${words} ${line.note ?? ""}`)} tag={tag ?? tagOf(`${words} ${line.note ?? ""}`)} size={28} className="enter" />
        </button>
      </div>
      {picking && (
        <div role="group" aria-label="Labels" className="enter mt-2 grid grid-cols-4 gap-1 sm:grid-cols-8">
          {TAGS.map((t) => (
            <button key={t} type="button" aria-pressed={tag === t} onClick={() => { keep({ tag: t }); setPicking(false); }} className="press grid justify-items-center gap-1 rounded-2xl py-2 text-[13px] font-medium text-ink/60 aria-pressed:bg-white aria-pressed:text-ink">
              <Thing tag={t} size={30} />{TAG_WORDS[t]}
            </button>
          ))}
        </div>
      )}
      {said?.voice && <PlaySaid line={line} className="mt-2 !bg-white" />}
    </div>
  );
}
