import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

// --- buttons ---------------------------------------------------------------------

const buttonBase =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&_svg]:size-4 [&_svg]:shrink-0";
const buttonVariants = {
  primary: "bg-brand text-white shadow-button hover:bg-brand-strong",
  secondary: "bg-surface text-ink ring-1 ring-line shadow-button hover:bg-hover",
  ghost: "text-muted hover:bg-hover hover:text-ink",
  danger: "bg-surface text-danger ring-1 ring-danger/25 shadow-button hover:bg-danger-soft",
  venmo: "bg-[#008cff] text-white hover:bg-[#0074d4]",
  paypal: "bg-[#ffc439] text-[#111b3a] hover:bg-[#f2b730]",
};
const buttonSizes = { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-12 px-5 text-base" };

type ButtonStyle = { variant?: keyof typeof buttonVariants; size?: keyof typeof buttonSizes };

export function buttonClass({ variant = "primary", size = "md" }: ButtonStyle = {}) {
  return cx(buttonBase, buttonVariants[variant], buttonSizes[size]);
}

export function Button({ variant, size, className, ...props }: ComponentProps<"button"> & ButtonStyle) {
  return <button className={cx(buttonClass({ variant, size }), className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: ComponentProps<typeof Link> & ButtonStyle) {
  return <Link className={cx(buttonClass({ variant, size }), className)} {...props} />;
}

// --- surfaces ----------------------------------------------------------------------

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("rounded-xl bg-surface shadow-card ring-1 ring-line", className)}>{children}</div>;
}

/** Title row inside a card: heading on the left, optional actions on the right. */
export function CardHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Page title, one-line description, and the page's main actions (top right). */
export function PageHeader({ title, description, actions, children }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

// --- tabs --------------------------------------------------------------------------

/** Underlined tab strip; each tab is a link, with an optional count pill. */
export function Tabs({ children, label }: { children: ReactNode; label: string }) {
  return (
    <nav aria-label={label} className="scroll-thin -mb-px flex gap-6 overflow-x-auto border-b border-line print:hidden">
      {children}
    </nav>
  );
}

export function TabLink({ href, active, count, children }: { href: string; active: boolean; count?: number; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "inline-flex shrink-0 items-center gap-2 border-b-2 pt-1 pb-3 text-sm whitespace-nowrap transition-colors",
        active ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink",
      )}
    >
      {children}
      {count != null && <CountPill active={active}>{count.toLocaleString()}</CountPill>}
    </Link>
  );
}

export function CountPill({ children, active, tone = "neutral" }: { children: ReactNode; active?: boolean; tone?: "neutral" | "alert" }) {
  return (
    <span
      className={cx(
        "inline-flex min-w-6 items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums",
        tone === "alert" ? "bg-danger text-white" : active ? "bg-ink/[0.07] text-ink" : "bg-ink/[0.05] text-muted",
      )}
    >
      {children}
    </span>
  );
}

// --- forms -------------------------------------------------------------------------

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "block w-full rounded-lg border-0 bg-surface px-3 h-10 text-sm ring-1 ring-line shadow-button placeholder:text-subtle focus:ring-2 focus:ring-brand outline-none disabled:bg-hover";

// --- labels ------------------------------------------------------------------------

type Tone = "neutral" | "ok" | "warn" | "danger" | "brand" | "info";

const softTones: Record<Tone, string> = {
  neutral: "bg-ink/[0.05] text-ink",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  brand: "bg-brand-soft text-brand-strong",
  info: "bg-info-soft text-info",
};

const dotTones: Record<Tone, string> = {
  neutral: "bg-subtle",
  ok: "bg-ok",
  warn: "bg-[#e5a50a]",
  danger: "bg-danger",
  brand: "bg-brand-bright",
  info: "bg-info",
};

/** Filled label, for emphasis ("High", "Required"). */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", softTones[tone])}>{children}</span>;
}

/** Outlined status with a colored dot ("● Contacted"). */
export function StatusPill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-surface px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink shadow-button ring-1 ring-line">
      <span className={cx("size-1.5 rounded-full", dotTones[tone])} aria-hidden />
      {children}
    </span>
  );
}

export function Notice({ tone = "warn", children }: { tone?: "warn" | "danger" | "ok" | "info"; children: ReactNode }) {
  const tones = {
    warn: "bg-warn-soft text-warn ring-warn/15",
    danger: "bg-danger-soft text-danger ring-danger/15",
    ok: "bg-ok-soft text-ok ring-ok/15",
    info: "bg-info-soft text-info ring-info/15",
  };
  return <div className={cx("rounded-lg px-4 py-3 text-sm ring-1", tones[tone])}>{children}</div>;
}

// --- people ------------------------------------------------------------------------

const avatarPalette = [
  "bg-[#eef2ff] text-[#4338ca]",
  "bg-[#fdf2e9] text-[#b45309]",
  "bg-[#e6f6f5] text-[#0d6560]",
  "bg-[#fce7f3] text-[#be185d]",
  "bg-[#ecfdf3] text-[#15803d]",
  "bg-[#f3e8ff] text-[#7e22ce]",
  "bg-[#e0f2fe] text-[#0369a1]",
];

export function initials(name: string): string {
  const parts = name.replace(/\bfamily\b/i, "").trim().split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase();
}

/** Initials in a soft color picked from the name, like a profile picture. */
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
        avatarPalette[h % avatarPalette.length],
        size === "md" ? "size-8 text-xs" : "size-6 text-[10px]",
      )}
    >
      {initials(name)}
    </span>
  );
}
