import Link from "next/link";
import { connection } from "next/server";
import { buttonClass, Card, cx } from "@/components/ui";
import { listWindows, resolveWindow } from "@/lib/catalog";
import { SUMMARY_STATUSES, summaryLines } from "@/lib/orders";
import { summarizeBySize } from "@/lib/pricing";
import { Flash, NoWindow, WindowSwitcher } from "../../shared";

const FILTERS = { committed: "Approved and later", paid: "Paid", all: "All submitted" } as const;

export default async function SummaryPage(props: PageProps<"/admin/summary">) {
  await connection();
  const sp = await props.searchParams;
  const [win, windows] = await Promise.all([resolveWindow(sp.w), listWindows()]);
  if (!win) return <NoWindow />;
  const filter = (Object.keys(FILTERS) as (keyof typeof FILTERS)[]).find((k) => k === sp.f) ?? "committed";
  const rows = await summaryLines(win.id, SUMMARY_STATUSES[filter]);
  const bySupplier = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = r.supplier ?? "No supplier set";
    bySupplier.set(k, [...(bySupplier.get(k) ?? []), r]);
  }
  const grand = rows.reduce((s, r) => s + r.qty, 0);

  return (
    <div className="space-y-5">
      <Flash message={sp.msg} />
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="font-display text-3xl font-light">Summary · {win.title}</h1>
        <WindowSwitcher windows={windows} current={win} path="/admin/summary" />
      </div>
      <h1 className="hidden font-display text-2xl print:block">{win.title}: size totals ({FILTERS[filter]})</h1>
      <div className="flex flex-wrap items-center gap-2 text-sm print:hidden">
        {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((k) => (
          <Link key={k} href={`/admin/summary?w=${win.id}&f=${k}`} className={cx("rounded-full px-3 py-1 ring-1", k === filter ? "bg-ink text-white ring-ink" : "ring-line hover:bg-brand-soft")}>
            {FILTERS[k]}
          </Link>
        ))}
        <span className="mx-2 text-muted">{grand} items</span>
        <a href={`/admin/export/summary?w=${win.id}&f=${filter}`} className={buttonClass({ variant: "secondary", size: "sm" })}>Size totals CSV</a>
        <a href={`/admin/export/lines?w=${win.id}&f=${filter}`} className={buttonClass({ variant: "secondary", size: "sm" })}>Every line CSV</a>
      </div>

      {rows.length === 0 && <p className="text-muted">No orders in this group yet.</p>}
      {[...bySupplier.entries()].map(([supplier, lines]) => (
        <section key={supplier}>
          <h2 className="mb-2 font-display text-xl font-light">{supplier}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {summarizeBySize(lines).map((it) => (
              <Card key={it.item} className="break-inside-avoid p-4">
                <div className="mb-2 flex items-baseline justify-between">
                  <span className="font-semibold">{it.item}</span>
                  <span className="text-sm text-muted">{it.total} total</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {it.sizes.map((s) => (
                    <span key={`${s.group}:${s.label}`} className={cx("rounded-md px-2 py-1 text-sm ring-1", s.group ? "ring-line" : "bg-warn-soft ring-warn/30")}>
                      <span className="text-muted">{s.group === "adult" ? "A " : s.group === "youth" ? "Y " : ""}{s.label}</span>{" "}
                      <strong className="tabular-nums">{s.qty}</strong>
                    </span>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
