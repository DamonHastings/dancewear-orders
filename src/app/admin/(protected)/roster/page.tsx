import Link from "next/link";
import { connection } from "next/server";
import { Badge, buttonClass, Card, inputClass } from "@/components/ui";
import { getOpenWindow } from "@/lib/catalog";
import { listOrders } from "@/lib/orders";
import { dancerName, familyLabel, listFamilies } from "@/lib/roster";
import { importRosterAction } from "../../actions";
import { Flash, StatusBadge, tableClass } from "../../shared";

export default async function RosterPage(props: PageProps<"/admin/roster">) {
  await connection();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const [families, win] = await Promise.all([listFamilies(), getOpenWindow()]);
  const orders = win ? await listOrders(win.id, "all") : [];
  const orderByFamily = new Map(orders.map((o) => [o.family_id, o]));
  const shown = q
    ? families.filter((f) => [familyLabel(f), ...f.contacts.map((c) => c.email), ...f.dancers.map(dancerName), ...f.dancers.map((d) => d.team ?? "")].some((s) => s.toLowerCase().includes(q)))
    : families;
  const dancerCount = families.reduce((s, f) => s + f.dancers.length, 0);

  return (
    <div className="space-y-6">
      <Flash message={sp.msg} />
      <h1 className="font-display text-3xl font-light">Roster</h1>
      <p className="-mt-4 text-muted">{families.length} families · {dancerCount} dancers</p>

      <Card className="p-5">
        <h2 className="font-display text-xl font-light">Import from CSV</h2>
        <p className="mt-1 mb-3 text-sm text-muted">
          Columns: <code>first name, last name, parent email(s), team, parent name</code>. Separate several emails with &ldquo;;&rdquo;.
          Dancers sharing an email become one family. Re-importing updates teams without duplicating.
        </p>
        <form action={importRosterAction} className="space-y-3">
          <input type="file" name="file" accept=".csv,text/csv" className="block text-sm" />
          <textarea name="csv" rows={3} placeholder={"Maya,Rodriguez,maria@example.com;carlos@example.com,Junior Elite,Maria Rodriguez"} className={`${inputClass} h-auto py-2 font-mono text-sm`} />
          <button className={buttonClass()}>Import</button>
        </form>
      </Card>

      <section>
        <form className="mb-3 flex gap-2">
          <input name="q" defaultValue={q} placeholder="Search name, email, team" className={`${inputClass} max-w-sm`} />
          <button className={buttonClass({ variant: "secondary" })}>Search</button>
        </form>
        <Card className="overflow-x-auto">
          <table className={tableClass}>
            <thead><tr><th>Family</th><th>Dancers</th><th>Emails</th><th>{win ? "Order" : ""}</th></tr></thead>
            <tbody>
              {shown.map((f) => {
                const o = orderByFamily.get(f.id);
                return (
                  <tr key={f.id}>
                    <td><Link href={`/admin/roster/${f.id}`} className="font-medium text-brand">{familyLabel(f)}</Link></td>
                    <td className="space-x-1">
                      {f.dancers.map((d) => (
                        <span key={d.id} className="whitespace-nowrap">
                          {dancerName(d)}
                          {d.team && <span className="text-xs text-muted"> ({d.team})</span>}
                          {d.added_by === "family" && <Badge tone="brand">added by family</Badge>}
                        </span>
                      ))}
                    </td>
                    <td className="text-xs text-muted">{f.contacts.map((c) => c.email).join(", ")}</td>
                    <td>{o ? <Link href={`/admin/orders/${o.id}`}><StatusBadge status={o.status} /></Link> : <span className="text-xs text-muted">none</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </section>
    </div>
  );
}
