"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-fetches the page every few seconds for a limited time, e.g. while waiting on a payment confirmation. */
export function AutoRefresh({ everyMs = 4000, forMs = 90_000 }: { everyMs?: number; forMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), everyMs);
    const stop = setTimeout(() => clearInterval(timer), forMs);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [router, everyMs, forMs]);
  return null;
}
