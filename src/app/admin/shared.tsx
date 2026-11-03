import Link from "next/link";
import { Badge, Notice, cx } from "@/components/ui";
import type { OrderWindow } from "@/lib/catalog";
import type { OrderStatus } from "@/lib/pricing";

export function Flash({ message }: { message: string | string[] | undefined }) {
  if (typeof message !== "string" || !message) return null;
  const bad = /^(Couldn't|Nothing)/.test(message);
  return (
    <div className="mb-4">
      <Notice tone={bad ? "danger" : "ok"}>{message}</Notice>
    </div>
  );
}

export const ADMIN_STATUS: Record<OrderStatus, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "brand" }> = {
  draft: { label: "Not submitted", tone: "neutral" },
  submitted: { label: "Needs review", tone: "warn" },
  quoted: { label: "Waiting on family", tone: "brand" },
  changes_requested: { label: "Changes requested", tone: "warn" },
  approved: { label: "Approved: send bill", tone: "warn" },
  billed: { label: "Billed", tone: "brand" },
  paid: { label: "Paid: to order", tone: "warn" },
  ordered: { label: "Ordered", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  const s = ADMIN_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function WindowSwitcher({ windows, current, path }: { windows: OrderWindow[]; current: OrderWindow; path: string }) {
  if (windows.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-1 text-sm">
      {windows.map((w) => (
        <Link key={w.id} href={`${path}?w=${w.id}`} className={cx("rounded-full px-3 py-1 ring-1", w.id === current.id ? "bg-ink text-white ring-ink" : "ring-line hover:bg-brand-soft")}>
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
  "w-full text-left text-sm [&_th]:px-3 [&_th]:py-2 [&_th]:font-semibold [&_th]:text-muted [&_td]:px-3 [&_td]:py-2.5 [&_tbody_tr]:border-t [&_tbody_tr]:border-line";

export const dollars = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2).replace(/\.00$/, ""));

/** Family name for list rows: the stored name, else "<last name> family", else the first email. */
export function rowFamilyLabel(o: { family_name: string | null; dancer_names: string[]; emails: string[] }) {
  if (o.family_name) return o.family_name;
  const last = o.dancer_names.map((n) => n.split(" ").slice(1).join(" ")).find(Boolean);
  return last ? `${last} family` : o.emails[0] ?? "Family";
}
