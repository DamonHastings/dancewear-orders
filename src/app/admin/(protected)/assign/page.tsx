import { connection } from "next/server";
import { DancerChecklist } from "@/components/DancerChecklist";
import { buttonClass, Card, Field, inputClass } from "@/components/ui";
import { db } from "@/lib/db";
import { listItems, listWindows, resolveWindow } from "@/lib/catalog";
import { dancerName, listDancers } from "@/lib/roster";
import { assignAction } from "../../actions";
import { Flash, NoWindow, WindowSwitcher } from "../../shared";

export default async function AssignPage(props: PageProps<"/admin/assign">) {
  await connection();
  const sp = await props.searchParams;
  const [win, windows] = await Promise.all([resolveWindow(sp.w), listWindows()]);
  if (!win) return <NoWindow />;
  const [items, dancers] = await Promise.all([listItems(win.id), listDancers()]);
  const item = items.find((i) => i.id === sp.item) ?? null;
  const has = item
    ? new Set(
        (await db()<{ dancer_id: string }[]>`
          select l.dancer_id from order_lines l join orders o on o.id = l.order_id
          where o.window_id = ${win.id} and l.item_id = ${item.id} and o.status <> 'cancelled'`).map((r) => r.dancer_id),
      )
    : new Set<string>();

  return (
    <div className="max-w-4xl space-y-5">
      <Flash message={sp.msg} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-light">Assign items</h1>
        <WindowSwitcher windows={windows} current={win} path="/admin/assign" />
      </div>
      <p className="-mt-3 text-muted">
        Add an item to dancers&apos; orders, like a required team jacket. Required items can&apos;t be removed by families; they still pick the size unless you set one.
      </p>

      <Card className="p-5">
        <form className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="w" value={win.id} />
          <Field label="Item">
            <select name="item" defaultValue={item?.id ?? ""} className={`${inputClass} min-w-64`}>
              <option value="">Choose an item…</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </Field>
          <button className={buttonClass({ variant: "secondary" })}>Choose</button>
        </form>
      </Card>

      {item && (
        <form action={assignAction} className="space-y-4">
          <input type="hidden" name="window_id" value={win.id} />
          <input type="hidden" name="item_id" value={item.id} />
          <Card className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Size" hint="Usually left for families to choose.">
              <select name="size_id" className={inputClass} defaultValue="">
                <option value="">Family chooses</option>
                {item.sizes.map((s) => <option key={s.id} value={s.id}>{s.size_group === "adult" ? "Adult" : "Youth"} {s.label}</option>)}
              </select>
            </Field>
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Type</legend>
              <label className="flex items-center gap-2"><input type="radio" name="required" value="1" defaultChecked className="accent-brand" /> Required</label>
              <label className="flex items-center gap-2"><input type="radio" name="required" value="0" className="accent-brand" /> Recommended (family can remove)</label>
            </fieldset>
          </Card>
          <Card className="p-5">
            <DancerChecklist dancers={dancers.map((d) => ({ id: d.id, name: dancerName(d), team: d.team, family: d.family_label, has: has.has(d.id) }))} />
          </Card>
          <button className={buttonClass()}>Add {item.name} to selected dancers</button>
        </form>
      )}
    </div>
  );
}
