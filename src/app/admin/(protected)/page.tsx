import Link from "next/link";
import { connection } from "next/server";
import { Card, cx } from "@/components/ui";
import { listWindows, resolveWindow } from "@/lib/catalog";
import { countByStatus, listOrders } from "@/lib/orders";
import { formatUsd, type OrderStatus } from "@/lib/pricing";
import { ADMIN_STATUS, Flash, NoWindow, rowFamilyLabel, StatusBadge, tableClass, WindowSwitcher } from "../shared";

const TABS: (OrderStatus | "open" | "all")[] = ["open", "submitted", "changes_requested", "quoted", "approved", "billed", "paid", "ordered", "draft", "cancelled", "all"];

export default async function AdminOrders(props: PageProps<"/admin">) {
  await connection();
  const sp = await props.searchParams;
  const [win, windows] = await Promise.all([resolveWindow(sp.w), listWindows()]);
  if (!win) return <NoWindow />;
  const tab = (TABS as string[]).includes(String(sp.s)) ? (sp.s as (typeof TABS)[number]) : "open";
  const [orders, counts] = await Promise.all([listOrders(win.id, tab), countByStatus(win.id)]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const label = (t: (typeof TABS)[number]) => (t === "open" ? "Active" : t === "all" ? "All" : ADMIN_STATUS[t].label);
  const count = (t: (typeof TABS)[number]) =>
    t === "all" ? total : t === "open" ? total - (counts.cancelled ?? 0) - (counts.ordered ?? 0) : counts[t] ?? 0;

  return (
    <div className="space-y-4">
      <Flash message={sp.msg} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-light">Orders · {win.title}</h1>
        <WindowSwitcher windows={windows} current={win} path="/admin" />
      </div>
      <div className="flex flex-wrap gap-1 text-sm">
        {TABS.map((t) => (
          <Link key={t} href={`/admin?w=${win.id}&s=${t}`} className={cx("rounded-full px-3 py-1 ring-1", t === tab ? "bg-ink text-white ring-ink" : "ring-line hover:bg-brand-soft")}>
            {label(t)} <span className="opacity-60">{count(t)}</span>
          </Link>
        ))}
      </div>
      <Card className="overflow-x-auto">
        <table className={tableClass}>
          <thead>
            <tr><th>Order</th><th>Family</th><th>Dancers</th><th>Items</th><th>Total</th><th>Status</th></tr>
          </thead>
          <tbody>
            {orders.length === 0 && (
              <tr><td colSpan={6} className="text-muted">No orders here.</td></tr>
            )}
            {orders.map((o) => (
              <tr key={o.id} className="hover:bg-lavender-soft/60">
                <td><Link href={`/admin/orders/${o.id}`} className="font-mono font-semibold text-brand">#{o.code}</Link></td>
                <td>
                  <Link href={`/admin/orders/${o.id}`} className="font-medium">{rowFamilyLabel(o)}</Link>
                  <div className="text-xs text-muted">{o.emails.join(", ")}</div>
                </td>
                <td>{o.dancer_names.join(", ")}</td>
                <td>{o.line_count}{o.unsized > 0 && <span className="text-warn"> ({o.unsized} unsized)</span>}</td>
                <td className="tabular-nums">{o.total_cents ? formatUsd(o.total_cents) : "—"}</td>
                <td><StatusBadge status={o.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
