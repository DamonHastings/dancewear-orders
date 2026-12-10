import Link from "next/link";
import { connection } from "next/server";
import { Plus, Search, Upload } from "lucide-react";
import { AddFamilyForm } from "@/components/AddFamilyForm";
import { Avatar, Badge, buttonClass, Card, inputClass, PageHeader } from "@/components/ui";
import { getOpenWindow } from "@/lib/catalog";
import { listOrders } from "@/lib/orders";
import { dancerName, familyLabel, listFamilies } from "@/lib/roster";
import { FamilyEmailsCell } from "@/components/FamilyEmailsCell";
import { importRosterAction, saveFamilyEmailsAction } from "../../actions";
import { Flash, StatusBadge, tableClass } from "../../shared";

export default async function RosterPage(props: PageProps<"/admin/roster">) {
  await connection();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const missing = sp.missing === "1";
  const [families, win] = await Promise.all([listFamilies(), getOpenWindow()]);
  const orders = win ? await listOrders(win.id, "all") : [];
  const orderByFamily = new Map(orders.map((o) => [o.family_id, o]));
  const noEmail = families.filter((f) => f.contacts.length === 0);
  const shown = (missing ? noEmail : families).filter(
    (f) => !q || [familyLabel(f), ...f.contacts.map((c) => c.email), ...f.dancers.map(dancerName), ...f.dancers.map((d) => d.team ?? "")].some((s) => s.toLowerCase().includes(q)),
  );
  const dancerCount = families.reduce((s, f) => s + f.dancers.length, 0);

  return (
    <div className="space-y-6">
      <Flash message={sp.msg} />
      <PageHeader
        title="Roster"
        description={
          <>
            {families.length} families · {dancerCount} dancers
            {noEmail.length > 0 && (
              <>
                {" · "}
                <Link href={missing ? "/admin/roster" : "/admin/roster?missing=1"} className="font-medium text-warn underline underline-offset-2">
                  {missing ? "Show all families" : `${noEmail.length} without a parent email`}
                </Link>
              </>
            )}
          </>
        }
        actions={
          <>
            <a href="#import" className={buttonClass({ variant: "secondary" })}><Upload aria-hidden />Import families</a>
            <a href="#add-family" className={buttonClass()}><Plus aria-hidden />Add family</a>
          </>
        }
      />

      <section>
        <form className="mb-3 flex gap-2">
          <label className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" aria-hidden />
            <input name="q" defaultValue={q} placeholder="Search name, email, team" aria-label="Search the roster" className={`${inputClass} pl-9`} />
          </label>
          {missing && <input type="hidden" name="missing" value="1" />}
          <button className={buttonClass({ variant: "secondary" })}>Search</button>
        </form>
        <Card className="scroll-thin overflow-x-auto">
          <table className={tableClass}>
            <thead><tr><th>Family</th><th>Dancers</th><th>Parent emails <span className="font-normal">(one per line, or separate with commas)</span></th><th>{win ? "Order" : ""}</th></tr></thead>
            <tbody>
              {shown.map((f) => {
                const o = orderByFamily.get(f.id);
                return (
                  <tr key={f.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={familyLabel(f)} />
                        <Link href={`/admin/roster/${f.id}`} className="font-medium whitespace-nowrap hover:underline">{familyLabel(f)}</Link>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col gap-0.5">
                        {f.dancers.map((d) => (
                          <span key={d.id} className="whitespace-nowrap">
                            {dancerName(d)}
                            {d.team && <span className="text-xs text-muted"> · {d.team}</span>}
                            {d.added_by === "family" && <> <Badge tone="brand">added by family</Badge></>}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <FamilyEmailsCell familyLabel={familyLabel(f)} emails={f.contacts.map((c) => c.email)} action={saveFamilyEmailsAction.bind(null, f.id)} />
                    </td>
                    <td>{o ? <Link href={`/admin/orders/${o.id}`}><StatusBadge status={o.status} /></Link> : <span className="text-xs text-subtle">No order</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </section>

      <Card className="p-5">
        <h2 id="add-family" className="scroll-mt-20 text-base font-semibold">Add a family</h2>
        <p className="mt-1 mb-3 text-sm text-muted">For a family that isn&apos;t in a CSV or on a paper form.</p>
        <AddFamilyForm back="/admin/roster" windowId={win?.id} />
      </Card>

      <Card className="scroll-mt-20 p-5">
        <h2 id="import" className="scroll-mt-20 text-base font-semibold">Import families from CSV</h2>
        <div className="mt-1 mb-3 space-y-1 text-sm text-muted">
          <p>
            One row per dancer, with their parent email(s). With a header row, columns are found by name in any order: dancer first and
            last name (or one <code>Dancer</code> column), any <code>Email</code> columns (several parents are fine), <code>Team</code>,{" "}
            <code>Parent name</code>. Without a header: <code>first name, last name, parent email(s), team, parent name</code>.
          </p>
          <p>
            Dancers sharing an email become one family. A dancer already on the roster (like one imported from a paper form with no
            email) gets the email added to their family instead of being added twice. Re-importing updates teams without duplicating.
          </p>
        </div>
        <form action={importRosterAction} className="space-y-3">
          <input type="file" name="file" accept=".csv,text/csv" className="block text-sm" />
          <textarea name="csv" rows={4} aria-label="CSV text" placeholder={"Dancer,Parent email,Team\nMaya Rodriguez,maria@example.com;carlos@example.com,Junior Elite"} className={`${inputClass} h-auto py-2 font-mono text-sm`} />
          <button className={buttonClass()}>Import</button>
        </form>
      </Card>
    </div>
  );
}
