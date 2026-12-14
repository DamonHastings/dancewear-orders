import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { OrderLines } from "@/components/OrderLines";
import { Page } from "@/components/SiteHeader";
import { StateForm } from "@/components/StateForm";
import { Badge, ButtonLink, Card, Field, inputClass, Notice } from "@/components/ui";
import { requireFamily } from "@/lib/auth";
import { getOpenWindow } from "@/lib/catalog";
import { getLines, getOrderForFamily } from "@/lib/orders";
import { familyCanEdit, formatUsd, STATUS_LABELS } from "@/lib/pricing";
import { approveMyOrder, requestMyChanges } from "../../actions";

export const metadata: Metadata = { title: "Review your order" };

export default async function ReviewPage(props: PageProps<"/order/review">) {
  await connection();
  const familyId = await requireFamily();
  const win = await getOpenWindow();
  const order = win ? await getOrderForFamily(win.id, familyId) : null;
  if (!order) redirect("/order");
  const lines = await getLines(order.id);
  const { submitted, approved, changes } = await props.searchParams;
  const priced = !["draft", "submitted", "changes_requested"].includes(order.status);

  return (
    <Page>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Your order</h1>
        <Badge tone={order.status === "quoted" || order.status === "billed" ? "warn" : "brand"}>{STATUS_LABELS[order.status]}</Badge>
      </div>
      <p className="mb-5 text-sm text-muted">
        {win?.title} · Order <span className="font-mono font-semibold text-ink">#{order.code}</span>
      </p>

      <div className="mb-5 space-y-3">
        {submitted && <Notice tone="ok">Thanks! Your order was sent to the studio. We&apos;ll email you the prices to approve.</Notice>}
        {approved && <Notice tone="ok">Approved, thank you! You can pay now, and we&apos;ll email you the bill with payment instructions.</Notice>}
        {changes && <Notice tone="ok">Your message was sent to the studio. You can also edit your order yourself and submit it again.</Notice>}
        {order.status === "billed" && (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span>Your bill is ready: <strong>{formatUsd(order.total_cents)}</strong></span>
            <ButtonLink href="/order/pay">Pay now</ButtonLink>
          </Card>
        )}
        {order.family_note && priced && (
          <Card className="p-4">
            <div className="text-sm font-medium text-muted">Note from the studio</div>
            <p className="mt-1 whitespace-pre-line">{order.family_note}</p>
          </Card>
        )}
      </div>

      <OrderLines lines={lines} withPrices={priced} total={priced ? order.total_cents : undefined} tax={order.tax_cents} />

      {familyCanEdit(order.status) && (
        <ButtonLink href="/order" variant="secondary" className="mt-5 w-full">Edit your order</ButtonLink>
      )}

      {order.status === "quoted" && (
        <div className="mt-6 space-y-4">
          <Card className="p-5">
            <h2 className="text-base font-semibold">Approve your order</h2>
            <p className="mt-1 mb-4 text-sm text-muted">
              Check each dancer&apos;s sizes. Once you approve, you can pay right away; we&apos;ll email you the bill too.
            </p>
            <StateForm action={approveMyOrder} submitLabel={`Approve ${formatUsd(order.total_cents)}`} pendingLabel="Approving…" buttonClassName="inline-flex h-11 w-full items-center justify-center rounded-md bg-brand px-4 font-medium tracking-wide text-white hover:bg-brand-strong disabled:opacity-50">
              <input type="hidden" name="order_id" value={order.id} />
              <Field label="Type your name to approve">
                <input name="name" required autoComplete="name" className={inputClass} />
              </Field>
            </StateForm>
          </Card>
          <Card className="p-5">
            <h2 className="text-base font-semibold">Need a change?</h2>
            <p className="mt-1 mb-4 text-sm text-muted">Tell the studio what to change, like a different size. They&apos;ll update it and send it back to you.</p>
            <StateForm action={requestMyChanges} submitLabel="Send change request" pendingLabel="Sending…" buttonClassName="inline-flex h-11 w-full items-center justify-center rounded-md bg-surface px-4 font-medium text-ink ring-1 ring-line hover:bg-hover disabled:opacity-50">
              <input type="hidden" name="order_id" value={order.id} />
              <Field label="What should change?">
                <textarea name="message" required rows={3} className={`${inputClass} h-auto py-2`} />
              </Field>
            </StateForm>
          </Card>
        </div>
      )}

      {order.approver_name && order.approved_at && ["approved", "billed", "paid", "ordered"].includes(order.status) && (
        <p className="mt-5 text-sm text-muted">
          Approved by {order.approver_name} on {order.approved_at.toLocaleDateString("en-US", { month: "long", day: "numeric" })}.
        </p>
      )}
      <ButtonLink href="/" variant="ghost" className="mt-4">Back to home</ButtonLink>
    </Page>
  );
}
