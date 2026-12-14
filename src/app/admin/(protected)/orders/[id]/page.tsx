import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AdminLineEditor } from "@/components/AdminLineEditor";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LocalTime } from "@/components/CopyText";
import { Avatar, buttonClass, Card, Field, inputClass, Notice } from "@/components/ui";
import { toBuilderLine } from "@/lib/builder";
import { getWindow, listItems } from "@/lib/catalog";
import { config } from "@/lib/config";
import { getEvents, getLines, getOrder } from "@/lib/orders";
import { adminCanEditLines, canTransition, formatUsd } from "@/lib/pricing";
import { familyLabel, getFamily } from "@/lib/roster";
import { adminNoteAction, adminSubmitAction, billAction, cancelAction, holdAction, markPaidAction, quoteAction, reopenAction, saveAdminLines } from "../../../actions";
import { Flash, HoldBadge, StatusBadge } from "../../../shared";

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
  studio_submitted: "Submitted by the studio",
  held: "Put on hold",
  released: "Hold released",
  paper_form_imported: "Imported from a paper form",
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
      <Link href={`/admin?w=${win.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">← Orders</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={familyLabel(family)} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{familyLabel(family)}</h1>
              <StatusBadge status={order.status} />
              {order.on_hold && <HoldBadge />}
            </div>
            <p className="mt-1 text-sm text-muted">
              <span className="font-mono font-medium text-ink">#{order.code}</span> · {win.title}
              {family.contacts.length > 0 && <> · {family.contacts.map((c) => c.email).join(", ")}</>} ·{" "}
              <Link href={`/admin/roster/${family.id}`} className="font-medium text-brand hover:underline">Family page</Link>
            </p>
          </div>
        </div>
        <Card className="px-4 py-3 text-right">
          <div className="text-xs font-medium text-muted">Quoted total</div>
          <div className="text-2xl font-semibold tracking-tight tabular-nums">{order.total_cents ? formatUsd(order.total_cents) : "—"}</div>
          {order.total_cents > 0 && (
            <div className="text-xs text-muted tabular-nums">
              {order.tax_cents ? `${formatUsd(order.total_cents - order.tax_cents)} + ${formatUsd(order.tax_cents)} tax` : "No tax (priced before tax was added)"}
            </div>
          )}
        </Card>
      </div>

      {family.contacts.length === 0 && (
        <Notice>
          <strong>No parent email on file.</strong> The family can&apos;t sign in or get the approval and bill emails yet.{" "}
          <Link href={`/admin/roster/${family.id}`} className="font-semibold underline">Add an email on the family page</Link>, then use
          Resend for approval or Resend bill here.
        </Notice>
      )}

      {lastRequest && (
        <Notice>
          <strong>Change request:</strong> {lastRequest.body ?? "(no message)"}
        </Notice>
      )}

      <section>
        <h2 className="mb-2 text-base font-semibold">Items</h2>
        {!editable && <p className="mb-2 text-sm text-muted">Lines are locked once an order is billed.</p>}
        <AdminLineEditor
          dancers={family.dancers.map((d) => ({ id: d.id, first_name: d.first_name, last_name: d.last_name, nickname: d.nickname }))}
          items={items.map((i) => ({ ...i, sizes: i.sizes.map((s) => ({ id: s.id, label: s.label, size_group: s.size_group, price_cents: s.price_cents })) }))}
          initialLines={lines.map(toBuilderLine)}
          editable={editable}
          save={save}
        />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {order.status === "draft" && (
          <Card className="p-5">
            <h2 className="text-base font-semibold">Submit for review</h2>
            <p className="mt-1 mb-3 text-sm text-muted">
              Submit it for the family, so it waits in Needs review and goes out with Send all for approval. No email is sent. Save line
              edits first.
            </p>
            <form action={adminSubmitAction}>
              <input type="hidden" name="id" value={order.id} />
              <button className={buttonClass({ variant: "secondary" })}>Submit for review</button>
            </form>
          </Card>
        )}
        {canTransition("quote", order.status) && (
          <Card className="p-5">
            <h2 className="text-base font-semibold">{order.status === "quoted" ? "Resend for approval" : order.status === "draft" ? "Or send it for approval now" : "Send for approval"}</h2>
            <p className="mt-1 mb-3 text-sm text-muted">Fills in catalog prices for any blank lines, adds {config.salesTaxPercent}% sales tax, totals the order, and emails the family to approve or request changes. Their bill goes out as soon as they approve. Save line edits first.</p>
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
            <h2 className="text-base font-semibold">{order.status === "billed" ? "Resend bill" : "Send bill"}</h2>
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
            <h2 className="text-base font-semibold">Mark paid</h2>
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
        {(order.on_hold || canTransition("quote", order.status)) && (
          <Card className="p-5">
            <h2 className="text-base font-semibold">{order.on_hold ? "On hold" : "Hold"}</h2>
            <p className="mt-1 mb-3 text-sm text-muted">
              {order.on_hold
                ? "Send all for approval skips this order until you release it. You can still send it on its own above."
                : "Leave this order out of Send all for approval, for example while you sort something out with the family."}
            </p>
            <form action={holdAction}>
              <input type="hidden" name="id" value={order.id} />
              <input type="hidden" name="hold" value={order.on_hold ? "0" : "1"} />
              <button className={buttonClass({ variant: "secondary", size: "sm" })}>{order.on_hold ? "Release hold" : "Put on hold"}</button>
            </form>
          </Card>
        )}
        <Card className="p-5">
          <h2 className="text-base font-semibold">Private note</h2>
          <form action={adminNoteAction} className="mt-3 space-y-3">
            <input type="hidden" name="id" value={order.id} />
            <textarea name="admin_note" rows={3} defaultValue={order.admin_note ?? ""} className={`${inputClass} h-auto py-2`} />
            <button className={buttonClass({ variant: "secondary", size: "sm" })}>Save note</button>
          </form>
        </Card>
      </div>

      <section>
        <h2 className="mb-2 text-base font-semibold">Timeline</h2>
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
