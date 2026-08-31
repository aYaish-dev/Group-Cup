"use client";

import { useEffect, useState } from "react";

const initialSeconds = 2 * 60 * 60 + 42 * 60 + 49;

function secondsUntil(target?: string, serverNow?: string) {
  if (!target) return initialSeconds;
  const offset = serverNow ? Date.parse(serverNow) - Date.now() : 0;
  return Math.max(0, Math.ceil((Date.parse(target) - (Date.now() + offset)) / 1000));
}

function TimeUnit({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col items-center">
      <div className="grid h-16 w-16 place-items-center rounded-xl border border-outline-variant/30 bg-surface-container/70 shadow-inner backdrop-blur-md">
        <span className="text-3xl font-bold tabular-nums text-primary">{value.toString().padStart(2, "0")}</span>
      </div>
      <span className="mt-1.5 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">{label}</span>
    </div>
  );
}

export function Countdown({ target, serverNow }: { target?: string; serverNow?: string }) {
  const [secondsLeft, setSecondsLeft] = useState(() => secondsUntil(target, serverNow));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft(secondsUntil(target, serverNow));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [target, serverNow]);

  const hours = Math.floor(secondsLeft / 3600);
  const minutes = Math.floor((secondsLeft % 3600) / 60);
  const seconds = secondsLeft % 60;

  return (
    <div className="flex w-full items-start justify-center gap-3" dir="ltr" aria-label={`${hours} hours, ${minutes} minutes and ${seconds} seconds`}>
      <TimeUnit value={hours} label="ساعات" />
      <span className="soft-pulse pt-3 text-2xl text-outline-variant">:</span>
      <TimeUnit value={minutes} label="دقيقة" />
      <span className="soft-pulse pt-3 text-2xl text-outline-variant">:</span>
      <TimeUnit value={seconds} label="ثانية" />
    </div>
  );
}
