"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "./ui";

/**
 * Submit button for the PDF upload. The form posts normally (no JS needed);
 * this just shows that reading is under way, since it can take a while.
 */
export function UploadFormsButton({ disabled }: { disabled?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = () => {
      setSeconds(0);
      setBusy(true);
    };
    form.addEventListener("submit", onSubmit);
    // Coming back with the browser's Back button: reset.
    const onShow = () => setBusy(false);
    window.addEventListener("pageshow", onShow);
    return () => {
      form.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button ref={ref} type="submit" disabled={disabled || busy} className={buttonClass()}>
        {busy ? "Reading forms…" : "Upload and read forms"}
      </button>
      {busy && (
        <span className="text-sm text-muted" role="status">
          Claude is reading the forms ({seconds}s). A big stack can take a couple of minutes; keep this page open.
        </span>
      )}
    </div>
  );
}
