"use client";

import { useState } from "react";

export function CopyText({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-stretch overflow-hidden rounded-md ring-1 ring-line">
      <code className="flex-1 bg-canvas px-3 py-2.5 font-mono text-sm break-all whitespace-pre-wrap">{text}</code>
      <button
        type="button"
        className="shrink-0 bg-surface px-3 text-sm font-semibold text-brand hover:bg-brand-soft"
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : label}
      </button>
    </div>
  );
}

export function LocalTime({ iso }: { iso: string }) {
  const d = new Date(iso);
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
    </time>
  );
}
