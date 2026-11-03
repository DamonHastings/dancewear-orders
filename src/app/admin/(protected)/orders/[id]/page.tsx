import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AdminLineEditor } from "@/components/AdminLineEditor";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LocalTime } from "@/components/CopyText";
import { buttonClass, Card, Field, inputClass, Notice } from "@/components/ui";
import { toBuilderLine } from "@/lib/builder";
import { getWindow, listItems } from "@/lib/catalog";
import { getEvents, getLines, getOrder } from "@/lib/orders";
import { adminCanEditLines, canTransition, formatUsd } from "@/lib/pricing";
import { familyLabel, getFamily } from "@/lib/roster";
import { adminNoteAction, billAction, cancelAction, markPaidAction, quoteAction, reopenAction, saveAdminLines } from "../../../actions";
import { Flash, StatusBadge } from "../../../shared";

const EVENT_LABELS: Record<string, string> = {
  submitted: "Family submitted the order",
  resubmitted: "Family resubmitted the order",
  quoted: "Sent for approval",
  changes_requested: "Family asked for changes",
  approved: "Family approved",
  edited_after_approval: "Edited after approval",
  billed: "Bill sent",
  bill_resent: "Bill re-sent",
  paid: "Marked paid",
  refunded: "Refunded",
  ordered: "Ordered from suppliers",
  cancelled: "Cancelled",
  reopened: "Reopened",
  item_assigned: "Studio item added",
  email: "Email",
  paypal: "PayPal notice",
};

export default async function AdminOrderPage(props: PageProps<"/admin/orders/[id]">) {
  await connection();
  const { id } = await props.params;
  const { msg } = await props.searchParams;
  const order = await getOrder(id);
  if (!order) notFound();
  const [family, win, lines, events] = await Promise.all([getFamily(order.family_id), getWindow(order.window_id), getLines(id), getEvents(id)]);
  if (!family || !win) notFound();
  const items = await listItems(win.id);
  const editable = adminCanEditLines(order.status);
  const lastRequest = order.status === "changes_requested" ? events.filter((e) => e.kind === "changes_requested").at(-1) : null;
  const save = saveAdminLines.bind(null, order.id);

  return (
    <div className="space-y-6">
      <Flash message={msg} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl font-light">{familyLabel(family)}</h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="mt-1 text-sm text-muted">
            <span className="font-mono font-semibold text-ink">#{order.code}</span> · {win.title} · {family.contacts.map((c) => c.email).join(", ")} ·{" "}
            <Link href={`/admin/roster/${family.id}`} className="text-brand underline">family</Link>
          </p>
        </div>
        <div className="text-right">
          <div className="text-sm text-muted">Quoted total</div>
          <div className="text-2xl font-semibold tabular-nums">{order.total_cents ? formatUsd(order.total_cents) : "—"}</div>
        </div>
      </div>

      {lastRequest && (
        <Notice>
          <strong>Change request:</strong> {lastRequest.body ?? "(no message)"}
        </Notice>
      )}

      <section>
        <h2 className="mb-2 font-display text-xl font-light">Items</h2>
        {!editable && <p className="mb-2 text-sm text-muted">Lines are locked once an order is billed.</p>}
        <AdminLineEditor
          dancers={family.dancers.map((d) => ({ id: d.id, first_name: d.first_name, last_name: d.last_name }))}
          items={items.map((i) => ({ ...i, sizes: i.sizes.map((s) => ({ id: s.id, label: s.label, size_group: s.size_group, price_cents: s.price_cents })) }))}
          initialLines={lines.map(toBuilderLine)}
          editable={editable}
          save={save}
        />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {canTransition("quote", order.status) && (
          <Card className="p-5">
            <h2 className="font-display text-xl font-light">{order.status === "quoted" ? "Resend for approval" : "Send for approval"}</h2>
            <p className="mt-1 mb-3 text-sm text-muted">Fills in catalog prices for any blank lines, totals the order, and emails the family to approve or request changes. Save line edits first.</p>
            <form action={quoteAction} className="space-y-3">
              <input type="hidden" name="id" value={order.id} />
              <Field label="Note to the family (optional)">
                <textarea name="family_note" rows={2} defaultValue={order.family_note ?? ""} className={`${inputClass} h-auto py-2`} />
              </Field>
              <button className={buttonClass()}>Email for approval</button>
            </form>
          </Card>
        )}
        {canTransition("bill", order.status) && (
          <Card className="p-5">
            <h2 className="font-display text-xl font-light">{order.status === "billed" ? "Resend bill" : "Send bill"}</h2>
            <p className="mt-1 mb-3 text-sm text-muted">
              Emails a bill for {formatUsd(order.total_cents)} with Venmo and PayPal instructions.
              {order.approver_name && <> Approved by {order.approver_name}.</>}
            </p>
            <form action={billAction}>
              <input type="hidden" name="id" value={order.id} />
              <button className={buttonClass({ variant: order.status === "billed" ? "secondary" : "primary" })}>{order.status === "billed" ? "Resend bill" : "Send bill"}</button>
            </form>
          </Card>
        )}
        {canTransition("markPaid", order.status) && (
          <Card className="p-5">
            <h2 className="font-display text-xl font-light">Mark paid</h2>
            <p className="mt-1 mb-3 text-sm text-muted">For Venmo or cash. PayPal payments confirm on their own.</p>
            <form action={markPaidAction} className="space-y-3">
              <input type="hidden" name="id" value={order.id} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Paid by">
                  <select name="method" className={inputClass} defaultValue="venmo_manual">
                    <option value="venmo_manual">Venmo</option>
                    <option value="paypal_link">PayPal</option>
                    <option value="other">Cash / check / other</option>
                  </select>
                </Field>
                <Field label="Reference (optional)">
                  <input name="ref" className={inputClass} placeholder="Venmo name or note" />
                </Field>
              </div>
              <ConfirmButton message={`Mark ${formatUsd(order.total_cents)} as paid?`} className={buttonClass()}>Mark paid</ConfirmButton>
            </form>
          </Card>
        )}
        <Card className="p-5">
          <h2 className="font-display text-xl font-light">Private note</h2>
          <form action={adminNoteAction} className="mt-3 space-y-3">
            <input type="hidden" name="id" value={order.id} />
            <textarea name="admin_note" rows={3} defaultValue={order.admin_note ?? ""} className={`${inputClass} h-auto py-2`} />
            <button className={buttonClass({ variant: "secondary", size: "sm" })}>Save note</button>
          </form>
        </Card>
      </div>

      <section>
        <h2 className="mb-2 font-display text-xl font-light">Timeline</h2>
        <Card className="divide-y divide-line">
          {events.length === 0 && <p className="px-4 py-3 text-muted">Nothing yet.</p>}
          {events.map((e) => (
            <div key={e.id} className="flex flex-wrap gap-x-3 px-4 py-2.5 text-sm">
              <span className="w-40 shrink-0 text-muted"><LocalTime iso={e.created_at.toISOString()} /></span>
              <span className="font-medium">{EVENT_LABELS[e.kind] ?? e.kind}</span>
              {e.body && <span className="basis-full whitespace-pre-line text-muted sm:basis-auto">{e.body}</span>}
            </div>
          ))}
        </Card>
      </section>

      <div className="flex gap-3">
        {canTransition("cancel", order.status) && (
          <form action={cancelAction}>
            <input type="hidden" name="id" value={order.id} />
            <ConfirmButton message="Cancel this order?" className={buttonClass({ variant: "danger", size: "sm" })}>Cancel order</ConfirmButton>
          </form>
        )}
        {order.status === "cancelled" && (
          <form action={reopenAction}>
            <input type="hidden" name="id" value={order.id} />
            <button className={buttonClass({ variant: "secondary", size: "sm" })}>Reopen</button>
          </form>
        )}
      </div>
    </div>
  );
}
