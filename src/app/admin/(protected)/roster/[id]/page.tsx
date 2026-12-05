import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { buttonClass, Card, Field, inputClass, Notice } from "@/components/ui";
import { getOpenWindow } from "@/lib/catalog";
import { getOrderForFamily } from "@/lib/orders";
import { familyLabel, getFamily } from "@/lib/roster";
import { addDancerAction, saveFamilyAction, startOrderAction, updateDancerAction } from "../../../actions";
import { Flash, StatusBadge } from "../../../shared";

export default async function FamilyPage(props: PageProps<"/admin/roster/[id]">) {
  await connection();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const [family, win] = await Promise.all([getFamily(id), getOpenWindow()]);
  if (!family) notFound();
  const order = win ? await getOrderForFamily(win.id, family.id) : null;
  const cell = `${inputClass} h-9`;

  return (
    <div className="max-w-3xl space-y-5">
      <Flash message={sp.msg} />
      <Link href="/admin/roster" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">← Roster</Link>
      <h1 className="text-2xl font-semibold tracking-tight">{familyLabel(family)}</h1>
      {family.contacts.length === 0 && (
        <Notice>
          <strong>No parent email yet.</strong> Add one below so the family can sign in to see and approve their order. If you&apos;ve already
          sent it for approval or billed it, open the order and use Resend afterwards.
        </Notice>
      )}

      {win && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <span>{win.title}: {order ? <StatusBadge status={order.status} /> : "no order yet"}</span>
          {order ? (
            <Link href={`/admin/orders/${order.id}`} className={buttonClass({ size: "sm" })}>Open order</Link>
          ) : (
            <form action={startOrderAction}>
              <input type="hidden" name="window_id" value={win.id} />
              <input type="hidden" name="family_id" value={family.id} />
              <button className={buttonClass({ size: "sm", variant: "secondary" })}>Start an order for them</button>
            </form>
          )}
        </Card>
      )}

      <Card className="p-5">
        <form action={saveFamilyAction} className="space-y-3">
          <input type="hidden" name="id" value={family.id} />
          <Field label="Family name (optional)" hint={`Shown as "${familyLabel({ ...family, name: null })}" when blank.`}>
            <input name="name" defaultValue={family.name ?? ""} className={inputClass} />
          </Field>
          <Field label="Parent emails" hint="One per line. Each can sign in and gets order emails. Paper-form families may have none yet.">
            <textarea name="emails" rows={3} defaultValue={family.contacts.map((c) => c.email).join("\n")} className={`${inputClass} h-auto py-2`} />
          </Field>
          <button className={buttonClass()}>Save family</button>
        </form>
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 text-base font-semibold">Dancers</h2>
        <div className="space-y-2">
          {family.dancers.map((d) => (
            <form key={d.id} action={updateDancerAction} className="grid grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2">
              <input type="hidden" name="id" value={d.id} />
              <input type="hidden" name="family_id" value={family.id} />
              <input name="first_name" defaultValue={d.first_name} required className={cell} aria-label="First name" />
              <input name="nickname" defaultValue={d.nickname ?? ""} placeholder="Nickname" className={cell} aria-label="Nickname" />
              <input name="last_name" defaultValue={d.last_name} className={cell} aria-label="Last name" />
              <input name="team" defaultValue={d.team ?? ""} placeholder="Team" className={cell} aria-label="Team" />
              <button className={buttonClass({ size: "sm", variant: "secondary" })}>Save</button>
            </form>
          ))}
          <form action={addDancerAction} className="grid grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2 border-t border-line pt-3">
            <input type="hidden" name="family_id" value={family.id} />
            <input name="first_name" required placeholder="First name" className={cell} />
            <input name="nickname" placeholder="Nickname" className={cell} />
            <input name="last_name" placeholder="Last name" className={cell} />
            <input name="team" placeholder="Team" className={cell} />
            <button className={buttonClass({ size: "sm" })}>Add</button>
          </form>
        </div>
      </Card>
    </div>
  );
}
