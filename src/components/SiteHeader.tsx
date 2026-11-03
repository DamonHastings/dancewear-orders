import Link from "next/link";
import type { ReactNode } from "react";
import { config } from "@/lib/config";

export function SiteHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="w-full border-b border-line/70 bg-surface">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="font-display text-lg font-light tracking-wide text-accent">
          {config.orgName}
        </Link>
        {right}
      </div>
    </header>
  );
}

/** Lavender band with the studio site's thin gold swoosh. */
export function Hero({ children }: { children: ReactNode }) {
  return (
    <section className="relative w-full overflow-hidden bg-lavender-soft">
      <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full" viewBox="0 0 400 64" preserveAspectRatio="none" fill="none" aria-hidden>
        <path d="M-10 44 C 80 58, 150 58, 210 38 S 330 12, 410 30" stroke="var(--color-gold)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <path d="M-10 54 C 90 40, 170 62, 250 52 S 360 34, 410 44" stroke="var(--color-brand-bright)" strokeOpacity="0.45" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="relative mx-auto w-full max-w-2xl px-4 pt-7 pb-10">{children}</div>
    </section>
  );
}

export function Page({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col">
      <SiteHeader right={right} />
      <div className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 pb-12">{children}</div>
      <footer className="mx-auto w-full max-w-2xl px-4 pb-8 text-center text-xs text-muted">
        Questions about sizes or your order? Reply to any order email.
      </footer>
    </main>
  );
}
