import Link from "next/link";
import { connection } from "next/server";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LocalTime } from "@/components/CopyText";
import { PrintButton } from "@/components/PrintButton";
import { Badge, buttonClass, Card, cx, Field, inputClass } from "@/components/ui";
import { listItems, listSuppliers, listWindows, resolveWindow } from "@/lib/catalog";
import { emailConfigured } from "@/lib/email";
import { lineDetails } from "@/lib/format";
import { listSubmissions, pendingSupplierLines } from "@/lib/orders";
import { saveSupplierAction, submitSupplierAction } from "../../actions";
import { Flash, NoWindow, tableClass, WindowSwitcher } from "../../shared";

export default async function SuppliersPage(props: PageProps<"/admin/suppliers">) {
  await connection();
  const sp = await props.searchParams;
  const [win, windows, suppliers] = await Promise.all([resolveWindow(sp.w), listWindows(), listSuppliers()]);
  if (!win) return <NoWindow />;
  const [items, submissions, pendingCounts] = await Promise.all([
    listItems(win.id),
    listSubmissions(win.id),
    Promise.all(suppliers.map(async (s) => [s.id, (await pendingSupplierLines(win.id, s.id)).length] as const)),
  ]);
  const counts = new Map(pendingCounts);
  const supplier = suppliers.find((s) => s.id === sp.s) ?? suppliers.find((s) => (counts.get(s.id) ?? 0) > 0) ?? suppliers[0];
  const lines = supplier ? await pendingSupplierLines(win.id, supplier.id) : [];
  const supplierItems = items.filter((i) => i.supplier_id === supplier?.id);
  const canEmail = supplier?.submit_method === "email" && Boolean(supplier.email) && emailConfigured();

  return (
    <div className="space-y-5">
      <Flash message={sp.msg} />
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="font-display text-3xl font-light">Suppliers · {win.title}</h1>
        <WindowSwitcher windows={windows} current={win} path="/admin/suppliers" />
      </div>
      <p className="-mt-3 text-muted print:hidden">Paid items that haven&apos;t been ordered yet. Once every item on an order is sent, the order is marked Ordered.</p>

      <div className="flex flex-wrap gap-1 text-sm print:hidden">
        {suppliers.map((s) => (
          <Link key={s.id} href={`/admin/suppliers?w=${win.id}&s=${s.id}`} className={cx("rounded-full px-3 py-1 ring-1", s.id === supplier?.id ? "bg-ink text-white ring-ink" : "ring-line hover:bg-brand-soft")}>
            {s.name} <span className="opacity-60">{counts.get(s.id) ?? 0}</span>
          </Link>
        ))}
      </div>

      {supplier && (
        <form action={submitSupplierAction} className="space-y-4">
          <input type="hidden" name="window_id" value={win.id} />
          <input type="hidden" name="supplier_id" value={supplier.id} />
          <div className="hidden print:block">
            <h1 className="font-display text-2xl">{supplier.name} order: {win.title}</h1>
          </div>
          {supplierItems.some((i) => i.supplier_url) && (
            <div className="flex flex-wrap gap-2 text-sm print:hidden">
              {supplierItems.filter((i) => i.supplier_url).map((i) => (
                <a key={i.id} href={i.supplier_url!} target="_blank" rel="noopener" className="rounded-md px-2 py-1 text-brand ring-1 ring-line hover:bg-brand-soft">{i.name} ↗</a>
              ))}
            </div>
          )}
          <Card className="overflow-x-auto">
            <table className={tableClass}>
              <thead><tr><th className="print:hidden" /><th>Item</th><th>Size / options</th><th>Qty</th><th>Dancer</th><th>Order</th></tr></thead>
              <tbody>
                {lines.length === 0 && <tr><td colSpan={6} className="text-muted">Nothing waiting for {supplier.name}.</td></tr>}
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td className="print:hidden"><input type="checkbox" name="line_id" value={l.id} defaultChecked className="size-4 accent-brand" aria-label="Include" /></td>
                    <td className="font-medium">{l.item_name}{l.style_code && <span className="text-xs text-muted"> {l.style_code}</span>}</td>
                    <td>{lineDetails(l)}</td>
                    <td className="tabular-nums">{l.qty}</td>
                    <td>{l.dancer_first} {l.dancer_last}</td>
                    <td><Link href={`/admin/orders/${l.order_id}`} className="font-mono text-brand">#{l.order_code}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {lines.length > 0 && (
            <Card className="space-y-3 p-5 print:hidden">
              {supplier.submit_method === "email" && (
                <Field label={`Note to ${supplier.name} (optional)`}>
                  <textarea name="note" rows={2} className={`${inputClass} h-auto py-2`} placeholder="Delivery date, contact, anything they need" />
                </Field>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {supplier.submit_method === "email" && (
                  <ConfirmButton message={`Email the selected items to ${supplier.email}?`} name="mode" value="email" className={buttonClass({})}>
                    Email order to {supplier.name}
                  </ConfirmButton>
                )}
                <PrintButton className={buttonClass({ variant: "secondary" })} label="Print sheet" />
              </div>
              {supplier.submit_method === "email" && !canEmail && (
                <p className="text-sm text-warn">
                  {!supplier.email ? `Add ${supplier.name}'s email below to send it.` : "Email isn't set up yet (Resend), so sending will fail. Print or mark ordered instead."}
                </p>
              )}
            </Card>
          )}
        </form>
      )}
      {supplier && lines.length > 0 && (
        <form action={submitSupplierAction} className="print:hidden">
          <input type="hidden" name="window_id" value={win.id} />
          <input type="hidden" name="supplier_id" value={supplier.id} />
          <input type="hidden" name="mode" value="manual" />
          {lines.map((l) => <input key={l.id} type="hidden" name="line_id" value={l.id} />)}
          <ConfirmButton message={`Mark all ${lines.length} items as ordered from ${supplier.name}?`} className={buttonClass({ variant: "secondary", size: "sm" })}>
            I ordered these myself: mark all {lines.length} as ordered
          </ConfirmButton>
        </form>
      )}

      <section className="print:hidden">
        <h2 className="mb-2 font-display text-xl font-light">Sent so far</h2>
        <Card className="divide-y divide-line">
          {submissions.length === 0 && <p className="px-4 py-3 text-muted">Nothing sent yet.</p>}
          {submissions.map((s) => (
            <div key={s.id} className="flex flex-wrap gap-3 px-4 py-2.5 text-sm">
              <span className="w-40 text-muted"><LocalTime iso={s.submitted_at.toISOString()} /></span>
              <span className="font-medium">{s.supplier_name}</span>
              <span>{s.line_count} items</span>
              <Badge>{s.method === "email" ? `emailed ${s.recipient ?? ""}` : "marked ordered"}</Badge>
            </div>
          ))}
        </Card>
      </section>

      <section className="print:hidden">
        <h2 className="mb-2 font-display text-xl font-light">Supplier settings</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {[...suppliers, null].map((s) => (
            <Card key={s?.id ?? "new"} className="p-4">
              <form action={saveSupplierAction} className="space-y-2">
                <input type="hidden" name="id" value={s?.id ?? ""} />
                <input type="hidden" name="w" value={win.id} />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Name"><input name="name" required defaultValue={s?.name ?? ""} placeholder="New supplier" className={`${inputClass} h-9`} /></Field>
                  <Field label="How we order">
                    <select name="submit_method" defaultValue={s?.submit_method ?? "manual"} className={`${inputClass} h-9`}>
                      <option value="email">Email them the order</option>
                      <option value="manual">I order myself</option>
                    </select>
                  </Field>
                </div>
                <Field label="Order email"><input name="email" type="email" defaultValue={s?.email ?? ""} className={`${inputClass} h-9`} /></Field>
                <Field label="Notes"><input name="notes" defaultValue={s?.notes ?? ""} className={`${inputClass} h-9`} /></Field>
                <button className={buttonClass({ variant: "secondary", size: "sm" })}>{s ? "Save" : "Add supplier"}</button>
              </form>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
