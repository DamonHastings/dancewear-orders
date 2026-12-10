import Link from "next/link";
import { connection } from "next/server";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Avatar, buttonClass, Card, CardHeader, PageHeader } from "@/components/ui";
import { config } from "@/lib/config";
import { resolveWindow } from "@/lib/catalog";
import { bulkApprovalStatuses, listOrders, listRowProblem, type OrderListRow } from "@/lib/orders";
import { holdAction, sendAllForApprovalAction } from "../../../actions";
import { Flash, NoWindow, rowFamilyLabel, StatusBadge, tableClass } from "../../../shared";

/** Preview of "Send all for approval": what goes, what can't yet, and what's held. */
export default async function SendAllPage(props: PageProps<"/admin/orders/send">) {
  await connection();
  const sp = await props.searchParams;
  const win = await resolveWindow(sp.w);
  if (!win) return <NoWindow />;
  const includeChanges = sp.changes === "1";
  const here = `/admin/orders/send?w=${win.id}${includeChanges ? "&changes=1" : ""}`;
  const [orders, changes] = await Promise.all([listOrders(win.id, bulkApprovalStatuses(includeChanges)), listOrders(win.id, "changes_requested")]);
  const held = orders.filter((o) => o.on_hold);
  const blocked = orders.filter((o) => !o.on_hold && listRowProblem(o));
  const ready = orders.filter((o) => !o.on_hold && !listRowProblem(o));
  const noEmail = ready.filter((o) => o.emails.length === 0).length;

  const table = (rows: OrderListRow[], action: (o: OrderListRow) => React.ReactNode, note?: (o: OrderListRow) => React.ReactNode) => (
    <div className="scroll-thin overflow-x-auto">
      <table className={tableClass}>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id}>
              <td className="w-px"><Link href={`/admin/orders/${o.id}`} className="font-mono text-[13px] font-medium text-brand hover:underline">#{o.code}</Link></td>
              <td>
                <div className="flex items-center gap-3">
                  <Avatar name={rowFamilyLabel(o)} size="sm" />
                  <div className="min-w-0">
                    <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">{rowFamilyLabel(o)}</Link>
                    <div className="truncate text-xs text-muted">{o.dancer_names.join(", ")}</div>
                  </div>
                </div>
              </td>
              <td className="text-ink/80">
                {note ? note(o) : <>{o.line_count} item{o.line_count === 1 ? "" : "s"}{o.emails.length === 0 && <span className="text-xs text-warn"> · no parent email</span>}</>}
              </td>
              <td><StatusBadge status={o.status} /></td>
              <td className="w-px text-right">{action(o)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  const holdButton = (o: OrderListRow, hold: boolean) => (
    <form action={holdAction}>
      <input type="hidden" name="id" value={o.id} />
      <input type="hidden" name="hold" value={hold ? "1" : "0"} />
      <input type="hidden" name="back" value={here} />
      <button className={buttonClass({ variant: "secondary", size: "sm" })}>{hold ? "Hold" : "Release"}</button>
    </form>
  );

  return (
    <div className="space-y-6">
      <Flash message={sp.msg} />
      <Link href={`/admin?w=${win.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">← Orders</Link>
      <PageHeader
        title="Send all for approval"
        description={`Prices every order that needs review in ${win.title} (catalog prices for blank lines, plus ${config.salesTaxPercent}% sales tax) and emails each family to approve. Hold an order to leave it out.`}
      />

      {(changes.length > 0 || includeChanges) && (
        <p className="text-sm text-muted">
          {includeChanges
            ? `Including ${changes.length} order${changes.length === 1 ? "" : "s"} where the family asked for changes. `
            : `${changes.length} order${changes.length === 1 ? " has" : "s have"} a change request from the family and ${changes.length === 1 ? "isn't" : "aren't"} included. `}
          <Link href={includeChanges ? `/admin/orders/send?w=${win.id}` : `/admin/orders/send?w=${win.id}&changes=1`} className="font-medium text-brand hover:underline">
            {includeChanges ? "Leave them out" : "Include them (make their changes first)"}
          </Link>
        </p>
      )}

      <Card className="overflow-hidden">
        <div className="p-4">
          <CardHeader
            title={`Ready to send (${ready.length})`}
            description={noEmail ? `${noEmail} of these have no parent email: they'll be priced, but you'll need to add an email and resend.` : undefined}
            actions={
              ready.length > 0 && (
                <form action={sendAllForApprovalAction}>
                  <input type="hidden" name="window_id" value={win.id} />
                  {includeChanges && <input type="hidden" name="changes" value="1" />}
                  {ready.map((o) => <input key={o.id} type="hidden" name="order_id" value={o.id} />)}
                  <ConfirmButton message={`Price and email ${ready.length} order${ready.length === 1 ? "" : "s"} for approval?`} className={buttonClass()}>
                    Send {ready.length} for approval
                  </ConfirmButton>
                </form>
              )
            }
          />
        </div>
        {ready.length ? table(ready, (o) => holdButton(o, true)) : <p className="border-t border-line px-4 py-6 text-center text-sm text-muted">Nothing waiting to send.</p>}
      </Card>

      {blocked.length > 0 && (
        <Card className="overflow-hidden">
          <div className="p-4"><CardHeader title={`Can't send yet (${blocked.length})`} description="Fix these on the order first; they're skipped." /></div>
          {table(blocked, (o) => holdButton(o, true), (o) => <span className="text-warn">{listRowProblem(o)}</span>)}
        </Card>
      )}

      {held.length > 0 && (
        <Card className="overflow-hidden">
          <div className="p-4"><CardHeader title={`On hold (${held.length})`} description="Left out until you release them." /></div>
          {table(held, (o) => holdButton(o, false))}
        </Card>
      )}
    </div>
  );
}
