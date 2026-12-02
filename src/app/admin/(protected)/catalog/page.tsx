import Link from "next/link";
import { connection } from "next/server";
import { Plus } from "lucide-react";
import { Badge, buttonClass, ButtonLink, Card, Field, inputClass, PageHeader } from "@/components/ui";
import { listItems, listWindows, resolveWindow } from "@/lib/catalog";
import { formatUsd } from "@/lib/pricing";
import { createWindowAction, updateWindowAction } from "../../actions";
import { Flash, tableClass, WindowSwitcher } from "../../shared";

export default async function CatalogPage(props: PageProps<"/admin/catalog">) {
  await connection();
  const sp = await props.searchParams;
  const [win, windows] = await Promise.all([resolveWindow(sp.w), listWindows()]);
  const items = win ? await listItems(win.id) : [];

  return (
    <div className="space-y-6">
      <Flash message={sp.msg} />
      <PageHeader
        title="Catalog"
        description={win ? `${win.title}: items, size runs, prices and suppliers. Families see active items while the window is open.` : "Start an order window to set up items."}
        actions={
          win && (
            <>
              <WindowSwitcher windows={windows} current={win} path="/admin/catalog" />
              <ButtonLink href={`/admin/catalog/items/new?w=${win.id}`}><Plus aria-hidden />Add item</ButtonLink>
            </>
          )
        }
      />

      {win && (
        <>
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Items ({items.length})</h2>
            </div>
            <Card className="overflow-x-auto">
              <table className={tableClass}>
                <thead><tr><th>Item</th><th>Supplier</th><th>Price</th><th>Sizes</th><th>Options</th><th /></tr></thead>
                <tbody>
                  {items.map((i) => {
                    const overrides = i.sizes.filter((s) => s.price_cents != null).length;
                    return (
                      <tr key={i.id} className={i.active ? "" : "opacity-50"}>
                        <td>
                          <Link href={`/admin/catalog/items/${i.id}`} className="font-medium text-brand">{i.name}</Link>
                          {i.style_code && <div className="text-xs text-muted">{i.style_code}</div>}
                        </td>
                        <td>
                          {i.supplier_name ?? <span className="text-warn">none</span>}
                          {i.supplier_url && <a href={i.supplier_url} target="_blank" rel="noopener" className="ml-1 text-brand">↗</a>}
                        </td>
                        <td className="tabular-nums">
                          {i.price_cents ? formatUsd(i.price_cents) : <span className="text-warn">$0</span>}
                          {overrides > 0 && <div className="text-xs text-muted">{overrides} size prices</div>}
                        </td>
                        <td className="text-xs text-muted">{i.sizes.map((s) => s.label).join(" ")}</td>
                        <td className="space-x-1">
                          {i.printed_name && <Badge>name +{formatUsd(i.printed_name_fee_cents)}</Badge>}
                          {i.embroidery && <Badge>embroidery +{formatUsd(i.embroidery_fee_cents)}</Badge>}
                          {i.colors.length > 0 && <Badge>{i.colors.length} colors</Badge>}
                          {!i.active && <Badge tone="danger">hidden</Badge>}
                        </td>
                        <td><Link href={`/admin/catalog/items/${i.id}`} className="text-brand">Edit</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </section>

          <Card className="p-5">
            <h2 className="text-base font-semibold">Order window</h2>
            <p className="mt-0.5 mb-4 text-sm text-muted">Name, dates and the note families see on the home page.</p>
            <form action={updateWindowAction} className="grid gap-3 md:grid-cols-4">
              <input type="hidden" name="id" value={win.id} />
              <div className="md:col-span-2"><Field label="Title"><input name="title" defaultValue={win.title} required className={inputClass} /></Field></div>
              <Field label="Status" hint="Families can order only while it's open (the newest open window).">
                <select name="status" defaultValue={win.status} className={inputClass}>
                  <option value="draft">Draft (hidden)</option>
                  <option value="open">Open</option>
                  <option value="closed">Closed</option>
                </select>
              </Field>
              <Field label="Order by (optional)"><input name="closes_at" type="date" defaultValue={win.closes_at ?? ""} className={inputClass} /></Field>
              <div className="md:col-span-4"><Field label="Note shown to families"><textarea name="notes" rows={2} defaultValue={win.notes ?? ""} className={`${inputClass} h-auto py-2`} /></Field></div>
              <div><button className={buttonClass()}>Save window</button></div>
            </form>
          </Card>
        </>
      )}

      <Card className="p-5">
        <h2 className="mb-1 text-base font-semibold">New order window</h2>
        <p className="mb-3 text-sm text-muted">Start a new season. Copy items to keep the same catalog and prices.</p>
        <form action={createWindowAction} className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2"><Field label="Title"><input name="title" required placeholder="Spring 2027 dancewear" className={inputClass} /></Field></div>
          <Field label="Status">
            <select name="status" defaultValue="draft" className={inputClass}>
              <option value="draft">Draft</option>
              <option value="open">Open</option>
            </select>
          </Field>
          <Field label="Copy items from">
            <select name="copy_from" defaultValue={win?.id ?? ""} className={inputClass}>
              <option value="">Nothing</option>
              {windows.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
            </select>
          </Field>
          <div><button className={buttonClass({ variant: "secondary" })}>Create window</button></div>
        </form>
      </Card>
    </div>
  );
}
