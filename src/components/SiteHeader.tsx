import Link from "next/link";
import type { ReactNode } from "react";
import { config } from "@/lib/config";

export function SiteHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 w-full border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand-bright to-accent text-xs font-bold text-white" aria-hidden>
            {config.orgName[0]}
          </span>
          <span className="text-sm font-semibold">{config.orgName}</span>
        </Link>
        {right}
      </div>
    </header>
  );
}

/** Page intro on white, under the header. */
export function Hero({ children }: { children: ReactNode }) {
  return (
    <section className="w-full border-b border-line bg-surface">
      <div className="mx-auto w-full max-w-2xl px-4 pt-8 pb-8">{children}</div>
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
