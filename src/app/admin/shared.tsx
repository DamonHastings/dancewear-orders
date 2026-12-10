import Link from "next/link";
import { Badge, Notice, StatusPill, cx } from "@/components/ui";
import type { OrderWindow } from "@/lib/catalog";
import type { OrderStatus } from "@/lib/pricing";

export function Flash({ message }: { message: string | string[] | undefined }) {
  if (typeof message !== "string" || !message) return null;
  const bad = /^(Couldn't|Nothing)/.test(message);
  return (
    <div className="mb-5" role="status">
      <Notice tone={bad ? "danger" : "ok"}>{message}</Notice>
    </div>
  );
}

export const ADMIN_STATUS: Record<OrderStatus, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "brand" | "info" }> = {
  draft: { label: "Not submitted", tone: "neutral" },
  submitted: { label: "Needs review", tone: "warn" },
  quoted: { label: "Waiting on family", tone: "info" },
  changes_requested: { label: "Changes requested", tone: "danger" },
  approved: { label: "Approved: send bill", tone: "warn" },
  billed: { label: "Billed", tone: "info" },
  paid: { label: "Paid: to order", tone: "brand" },
  ordered: { label: "Ordered", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  const s = ADMIN_STATUS[status];
  return <StatusPill tone={s.tone}>{s.label}</StatusPill>;
}

export function WindowSwitcher({ windows, current, path }: { windows: OrderWindow[]; current: OrderWindow; path: string }) {
  if (windows.length < 2) return null;
  return (
    <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-ink/[0.05] p-0.5 text-sm" role="group" aria-label="Order window">
      {windows.map((w) => (
        <Link
          key={w.id}
          href={`${path}?w=${w.id}`}
          aria-current={w.id === current.id ? "true" : undefined}
          className={cx("rounded-md px-3 py-1", w.id === current.id ? "bg-surface font-medium text-ink shadow-card" : "text-muted hover:text-ink")}
        >
          {w.title}
          {w.status !== "open" && <span className="opacity-60"> ({w.status})</span>}
        </Link>
      ))}
    </div>
  );
}

export function NoWindow() {
  return (
    <p className="text-muted">
      No order window yet. <Link href="/admin/catalog" className="font-medium text-brand underline">Create one</Link> first.
    </p>
  );
}

export const tableClass =
  "w-full text-left text-sm [&_th]:px-4 [&_th]:py-3 [&_th]:text-[13px] [&_th]:font-medium [&_th]:text-muted [&_th]:whitespace-nowrap [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle [&_tbody_tr]:border-t [&_tbody_tr]:border-line [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-[#fafafb]";

export const dollars = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2).replace(/\.00$/, ""));

/** Family name for list rows: the stored name, else "<last name> family", else the first email. */
export function rowFamilyLabel(o: { family_name: string | null; dancer_names: string[]; emails: string[] }) {
  if (o.family_name) return o.family_name;
  const last = o.dancer_names.map((n) => n.split(" ").slice(1).join(" ")).find(Boolean);
  return last ? `${last} family` : o.emails[0] ?? "Family";
}

/** Shown next to the status of an order left out of "Send all for approval". */
export function HoldBadge() {
  return <Badge tone="warn">On hold</Badge>;
}
