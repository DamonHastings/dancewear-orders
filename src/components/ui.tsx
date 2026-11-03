import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { formatUsd } from "@/lib/pricing";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function ProgressBar({
  raised,
  goal,
  size = "md",
  label = true,
}: {
  raised: number;
  goal: number;
  size?: "sm" | "md";
  label?: boolean;
}) {
  const pct = goal > 0 ? Math.min(100, (raised / goal) * 100) : 0;
  return (
    <div>
      {label && (
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <span className={cx("font-semibold tabular-nums", size === "md" ? "text-2xl" : "text-base")}>
            {formatUsd(raised)}
            <span className="font-normal text-muted text-sm"> raised of {formatUsd(goal)}</span>
          </span>
          <span className="text-sm text-muted tabular-nums">{Math.floor(pct)}%</span>
        </div>
      )}
      <div
        className={cx("w-full overflow-hidden rounded-full bg-lavender", size === "md" ? "h-3" : "h-2")}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={raised}
        aria-label="Amount raised"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-brand-bright to-accent transition-[width] duration-500"
          style={{ width: `${Math.max(pct, raised > 0 ? 2 : 0)}%` }}
        />
      </div>
    </div>
  );
}

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-md font-medium tracking-wide transition-colors disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const buttonVariants = {
  primary: "bg-brand text-white hover:bg-brand-strong",
  secondary: "bg-surface text-ink ring-1 ring-line hover:bg-lavender-soft",
  ghost: "text-brand hover:bg-brand-soft/60",
  danger: "bg-surface text-danger ring-1 ring-danger/30 hover:bg-danger-soft",
  venmo: "bg-[#008cff] text-white hover:bg-[#0074d4]",
  paypal: "bg-[#ffc439] text-[#111b3a] hover:bg-[#f2b730]",
};
const buttonSizes = { sm: "h-9 px-3 text-sm", md: "h-11 px-4", lg: "h-13 px-5 text-lg" };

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

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("rounded-lg bg-surface ring-1 ring-line", className)}>{children}</div>;
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "block w-full rounded-md border-0 bg-surface px-3 h-11 text-base ring-1 ring-line placeholder:text-muted/70 focus:ring-2 focus:ring-brand outline-none";

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "ok" | "warn" | "danger" | "brand"; children: ReactNode }) {
  const tones = {
    neutral: "bg-line/60 text-ink",
    ok: "bg-ok-soft text-ok",
    warn: "bg-warn-soft text-warn",
    danger: "bg-danger-soft text-danger",
    brand: "bg-brand-soft text-brand-strong",
  };
  return <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold", tones[tone])}>{children}</span>;
}

export function Notice({ tone = "warn", children }: { tone?: "warn" | "danger" | "ok"; children: ReactNode }) {
  const tones = { warn: "bg-warn-soft text-warn", danger: "bg-danger-soft text-danger", ok: "bg-ok-soft text-ok" };
  return <div className={cx("rounded-md px-4 py-3 text-sm", tones[tone])}>{children}</div>;
}
