import Link from "next/link";
import { connection } from "next/server";
import { AddFamilyForm } from "@/components/AddFamilyForm";
import { buttonClass, Card, Field, inputClass, PageHeader } from "@/components/ui";
import { resolveWindow } from "@/lib/catalog";
import { listOrders } from "@/lib/orders";
import { dancerName, familyLabel, listFamilies } from "@/lib/roster";
import { startOrderAction } from "../../../actions";
import { Flash, NoWindow } from "../../../shared";

/** Start an order for a family on the roster, or add a new family and start theirs. */
export default async function NewOrderPage(props: PageProps<"/admin/orders/new">) {
  await connection();
  const sp = await props.searchParams;
  const win = await resolveWindow(sp.w);
  if (!win) return <NoWindow />;
  const [families, orders] = await Promise.all([listFamilies(), listOrders(win.id, "all")]);
  const hasOrder = new Set(orders.map((o) => o.family_id));
  const available = families.filter((f) => !hasOrder.has(f.id));
  const here = `/admin/orders/new?w=${win.id}`;

  return (
    <div className="max-w-3xl space-y-6">
      <Flash message={sp.msg} />
      <Link href={`/admin?w=${win.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">← Orders</Link>
      <PageHeader title="New order" description={`Start a ${win.title} order for a family. You add the items on the next page.`} />

      <Card className="p-5">
        <h2 className="text-base font-semibold">A family on the roster</h2>
        {available.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Every family already has an order in {win.title}. Add a new family below.</p>
        ) : (
          <form action={startOrderAction} className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="window_id" value={win.id} />
            <input type="hidden" name="back" value={here} />
            <div className="min-w-64 flex-1">
              <Field label="Family">
                <select name="family_id" required className={inputClass} defaultValue="">
                  <option value="" disabled>Pick a family…</option>
                  {available.map((f) => (
                    <option key={f.id} value={f.id}>
                      {familyLabel(f)}{f.dancers.length ? `: ${f.dancers.map(dancerName).join(", ")}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <button className={buttonClass()}>Start order</button>
          </form>
        )}
        {available.length < families.length && (
          <p className="mt-2 text-xs text-muted">Families that already have an order are left out; find theirs on the Orders list.</p>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 text-base font-semibold">A new family</h2>
        <AddFamilyForm back={here} windowId={win.id} startOrder />
      </Card>
    </div>
  );
}
