import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { buttonClass, Card, Field, inputClass } from "@/components/ui";
import { getItem, getWindow, listSuppliers, type Item } from "@/lib/catalog";
import { saveItemAction } from "../../../../actions";
import { dollars, Flash } from "../../../../shared";

export default async function ItemPage(props: PageProps<"/admin/catalog/items/[id]">) {
  await connection();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const isNew = id === "new";
  const item: Item | null = isNew ? null : await getItem(id);
  if (!isNew && !item) notFound();
  const win = await getWindow(item?.window_id ?? String(sp.w ?? ""));
  if (!win) notFound();
  const suppliers = await listSuppliers();
  const youth = item?.sizes.filter((s) => s.size_group === "youth") ?? [];
  const adult = item?.sizes.filter((s) => s.size_group === "adult") ?? [];
  const check = "size-4 accent-brand";

  return (
    <div className="max-w-3xl space-y-4">
      <Flash message={sp.msg} />
      <Link href={`/admin/catalog?w=${win.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">← {win.title}</Link>
      <h1 className="text-2xl font-semibold tracking-tight">{item?.name ?? "New item"}</h1>
      <form action={saveItemAction} className="space-y-4">
        <input type="hidden" name="id" value={item?.id ?? ""} />
        <input type="hidden" name="window_id" value={win.id} />
        <Card className="grid gap-3 p-5 md:grid-cols-2">
          <Field label="Name"><input name="name" required defaultValue={item?.name} className={inputClass} /></Field>
          <Field label="Style code"><input name="style_code" defaultValue={item?.style_code ?? ""} className={inputClass} /></Field>
          <Field label="Supplier">
            <select name="supplier_id" defaultValue={item?.supplier_id ?? ""} className={inputClass}>
              <option value="">Not set</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Supplier link (for ordering)"><input name="supplier_url" type="url" defaultValue={item?.supplier_url ?? ""} className={inputClass} /></Field>
          <Field label="Price to families ($)"><input name="price" inputMode="decimal" defaultValue={dollars(item?.price_cents)} className={inputClass} /></Field>
          <Field label="Studio cost ($)" hint="Private, for margin."><input name="cost" inputMode="decimal" defaultValue={dollars(item?.cost_cents)} className={inputClass} /></Field>
          <Field label="Colors" hint="Comma-separated. Leave blank if there's no choice."><input name="colors" defaultValue={item?.colors.join(", ")} className={inputClass} /></Field>
          <Field label="Photo URL (https, optional)"><input name="image_url" type="url" defaultValue={item?.image_url ?? ""} className={inputClass} /></Field>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2"><input type="checkbox" name="printed_name" defaultChecked={item?.printed_name} className={check} /> Printed name</label>
            <input name="printed_name_fee" inputMode="decimal" placeholder="fee $" defaultValue={dollars(item?.printed_name_fee_cents)} className={`${inputClass} w-24`} />
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2"><input type="checkbox" name="embroidery" defaultChecked={item?.embroidery ?? true} className={check} /> Embroidery</label>
            <input name="embroidery_fee" inputMode="decimal" placeholder="fee $" defaultValue={dollars(item?.embroidery_fee_cents)} className={`${inputClass} w-24`} />
          </div>
          <Field label="Sort order"><input name="sort" type="number" defaultValue={item?.sort ?? 100} className={inputClass} /></Field>
          <label className="flex items-center gap-2 self-end pb-3"><input type="checkbox" name="active" defaultChecked={item?.active ?? true} className={check} /> Shown to families</label>
        </Card>

        <Card className="grid gap-3 p-5 md:grid-cols-2">
          <Field label="Youth sizes" hint="e.g. XS, S, M, L, XL"><input name="youth_sizes" defaultValue={youth.map((s) => s.label).join(", ")} className={inputClass} /></Field>
          <Field label="Adult sizes" hint="Sizes already ordered can't be removed."><input name="adult_sizes" defaultValue={adult.map((s) => s.label).join(", ")} className={inputClass} /></Field>
        </Card>

        {item && item.sizes.length > 0 && (
          <Card className="p-5">
            <h2 className="text-base font-semibold">Size prices</h2>
            <p className="mb-3 text-sm text-muted">Blank uses the item price. Set a price only for sizes that cost more, like adult XXL.</p>
            <div className="grid grid-cols-[auto_1fr_1fr] items-center gap-x-3 gap-y-2 text-sm sm:max-w-md">
              <span className="font-semibold text-muted">Size</span><span className="font-semibold text-muted">Price $</span><span className="font-semibold text-muted">Cost $</span>
              {item.sizes.map((s) => (
                <div key={s.id} className="contents">
                  <span>{s.size_group === "adult" ? "Adult" : "Youth"} {s.label}</span>
                  <input name={`size_price_${s.id}`} inputMode="decimal" placeholder={dollars(item.price_cents)} defaultValue={dollars(s.price_cents)} className={`${inputClass} h-9`} />
                  <input name={`size_cost_${s.id}`} inputMode="decimal" placeholder={dollars(item.cost_cents)} defaultValue={dollars(s.cost_cents)} className={`${inputClass} h-9`} />
                </div>
              ))}
            </div>
          </Card>
        )}
        <button className={buttonClass()}>{item ? "Save item" : "Add item"}</button>
      </form>
    </div>
  );
}
