import { Download, FileUp, Plus, Receipt, Send } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { BulkMarkPaidBar, MarkOnePaidButton, SelectAllPaid } from "@/components/BulkMarkPaid";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Avatar, buttonClass, ButtonLink, Card, PageHeader, TabLink, Tabs } from "@/components/ui";
import { listWindows, resolveWindow } from "@/lib/catalog";
import { countByStatus, listRowProblem, listOrders } from "@/lib/orders";
import { canTransition, formatUsd, type OrderStatus } from "@/lib/pricing";
import { billApprovedAction } from "../actions";
import { ADMIN_STATUS, Flash, HoldBadge, NoWindow, rowFamilyLabel, StatusBadge, tableClass, WindowSwitcher } from "../shared";

const TABS: (OrderStatus | "open" | "all" | "held")[] = ["open", "submitted", "changes_requested", "quoted", "approved", "billed", "paid", "ordered", "draft", "cancelled", "held", "all"];

export default async function AdminOrders(props: PageProps<"/admin">) {
  await connection();
  const sp = await props.searchParams;
  const [win, windows] = await Promise.all([resolveWindow(sp.w), listWindows()]);
  if (!win) return <NoWindow />;
  const tab = (TABS as string[]).includes(String(sp.s)) ? (sp.s as (typeof TABS)[number]) : "open";
  const [orders, counts] = await Promise.all([listOrders(win.id, tab), countByStatus(win.id)]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0); // includes the "held" count; taken off below
  const label = (t: (typeof TABS)[number]) => (t === "open" ? "Active" : t === "all" ? "All" : t === "held" ? "On hold" : ADMIN_STATUS[t].label);
  const ready = (await listOrders(win.id, "submitted")).filter((o) => !o.on_hold && !listRowProblem(o)).length;
  // Only orders approved before approval sent the bill by itself. Families can only pay in the open window.
  const unbilled = win.status === "open" ? counts.approved ?? 0 : 0;
  const count = (t: (typeof TABS)[number]) =>
    t === "all" ? total - (counts.held ?? 0) : t === "open" ? total - (counts.held ?? 0) - (counts.cancelled ?? 0) - (counts.ordered ?? 0) : counts[t] ?? 0;
  // Billed orders can be marked paid right from the list, one at a time or ticked together.
  const payable = (o: (typeof orders)[number]) => canTransition("markPaid", o.status) && o.total_cents > 0;
  const canPay = orders.some(payable);
  const payForm = "mark-paid";
  const cols = canPay ? 7 : 6;

  return (
    <div className="space-y-6">
      <Flash message={sp.msg} />
      <PageHeader
        title="Orders"
        description={`${win.title}: review, price, bill and track every family's order.`}
        actions={
          <>
            <WindowSwitcher windows={windows} current={win} path="/admin" />
            <ButtonLink href={`/admin/import?w=${win.id}`} variant="secondary"><FileUp aria-hidden />Import paper forms</ButtonLink>
            <ButtonLink href={`/admin/orders/new?w=${win.id}`} variant="secondary"><Plus aria-hidden />New order</ButtonLink>
            <ButtonLink href={`/admin/orders/send?w=${win.id}`} variant={ready ? "primary" : "secondary"}>
              <Send aria-hidden />Send all for approval{ready > 0 && ` (${ready})`}
            </ButtonLink>
            {unbilled > 0 && (
              <form action={billApprovedAction}>
                <input type="hidden" name="window_id" value={win.id} />
                <ConfirmButton
                  message={`Email bills to ${unbilled} ${unbilled === 1 ? "family" : "families"} who already approved?`}
                  className={buttonClass()}
                >
                  <Receipt aria-hidden />Send bills to approved ({unbilled})
                </ConfirmButton>
              </form>
            )}
            <a href={`/admin/export/lines?w=${win.id}&f=all`} className={buttonClass({ variant: "secondary" })}>
              <Download aria-hidden />Export
            </a>
          </>
        }
      >
        <Tabs label="Order status">
          {TABS.filter((t) => t === tab || ["open", "submitted", "all"].includes(t) || count(t) > 0).map((t) => (
            <TabLink key={t} href={`/admin?w=${win.id}&s=${t}`} active={t === tab} count={count(t)}>
              {label(t)}
            </TabLink>
          ))}
        </Tabs>
      </PageHeader>

      <Card className="overflow-hidden">
        {canPay && <BulkMarkPaidBar formId={payForm} back={`/admin?w=${win.id}&s=${tab}`} />}
        <div className="scroll-thin overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>{canPay && <th className="w-0 !pr-0"><SelectAllPaid formId={payForm} /></th>}<th>Order</th><th>Family</th><th>Dancers</th><th>Items</th><th className="text-right">Total</th><th>Status</th></tr>
            </thead>
            <tbody>
              {orders.length === 0 && (
                <tr><td colSpan={cols} className="py-10 text-center text-muted">No orders here.</td></tr>
              )}
              {orders.map((o) => {
                const family = rowFamilyLabel(o);
                return (
                  <tr key={o.id}>
                    {canPay && (
                      <td className="!pr-0">
                        {payable(o) && (
                          <input type="checkbox" form={payForm} name="id" value={o.id} data-cents={o.total_cents} className="size-4 accent-brand" aria-label={`Select #${o.code}`} />
                        )}
                      </td>
                    )}
                    <td><Link href={`/admin/orders/${o.id}`} className="font-mono text-[13px] font-medium text-brand hover:underline">#{o.code}</Link></td>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={family} />
                        <div className="min-w-0">
                          <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">{family}</Link>
                          <div className="truncate text-xs text-muted">{o.emails.length ? o.emails.join(", ") : "No email yet"}</div>
                        </div>
                      </div>
                    </td>
                    <td className="text-ink/80">{o.dancer_names.join(", ")}</td>
                    <td className="tabular-nums">{o.line_count}{o.unsized > 0 && <span className="text-xs text-warn"> ({o.unsized} unsized)</span>}</td>
                    <td className="text-right font-medium tabular-nums">{o.total_cents ? formatUsd(o.total_cents) : <span className="text-subtle">—</span>}</td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={o.status} />{o.on_hold && <HoldBadge />}
                        {payable(o) && <MarkOnePaidButton formId={payForm} id={o.id} code={o.code} cents={o.total_cents} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="border-t border-line px-4 py-3 text-sm text-muted">
          {orders.length} {orders.length === 1 ? "order" : "orders"}{tab !== "all" && ` · ${count("all")} in ${win.title}`}
        </div>
      </Card>
    </div>
  );
}
