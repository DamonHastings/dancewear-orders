import { connection } from "next/server";
import { Download, FileText } from "lucide-react";
import { buttonClass, Card, cx, PageHeader, TabLink, Tabs } from "@/components/ui";
import { listWindows, resolveWindow } from "@/lib/catalog";
import { NO_SUPPLIER, SUMMARY_STATUSES, summaryLines } from "@/lib/orders";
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
    <div className="space-y-6">
      <Flash message={sp.msg} />
      <div className="print:hidden">
        <PageHeader
          title="Summary"
          description={`${win.title}: what to order, by supplier, item and size. ${grand} items.`}
          actions={
            <>
              <WindowSwitcher windows={windows} current={win} path="/admin/summary" />
              <a href={`/admin/export/summary?w=${win.id}&f=${filter}`} className={buttonClass({ variant: "secondary" })}><Download aria-hidden />Size totals CSV</a>
              <a href={`/admin/export/lines?w=${win.id}&f=${filter}`} className={buttonClass({ variant: "secondary" })}><Download aria-hidden />Every line CSV</a>
              <a href={`/admin/export/pdf?w=${win.id}&f=${filter}`} className={buttonClass()}><FileText aria-hidden />All suppliers PDF</a>
            </>
          }
        >
          <Tabs label="Which orders">
            {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((k) => (
              <TabLink key={k} href={`/admin/summary?w=${win.id}&f=${k}`} active={k === filter}>
                {FILTERS[k]}
              </TabLink>
            ))}
          </Tabs>
        </PageHeader>
      </div>
      <h1 className="hidden text-xl font-semibold print:block">{win.title}: size totals ({FILTERS[filter]})</h1>

      {rows.length === 0 && <p className="text-muted">No orders in this group yet.</p>}
      {[...bySupplier.entries()].map(([supplier, lines]) => {
        const param = encodeURIComponent(supplier === "No supplier set" ? NO_SUPPLIER : supplier);
        const qty = lines.reduce((sum, l) => sum + l.qty, 0);
        return (
        <section key={supplier} aria-label={supplier}>
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="text-base font-semibold">{supplier}</h2>
            <span className="text-sm text-muted">{qty} items</span>
            <span className="ml-auto flex flex-wrap gap-1.5 print:hidden">
              <a href={`/admin/export/summary?w=${win.id}&f=${filter}&supplier=${param}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
                <Download aria-hidden /><span className="sr-only">{supplier === "No supplier set" ? "" : `${supplier} `}</span>Size totals CSV
              </a>
              <a href={`/admin/export/lines?w=${win.id}&f=${filter}&supplier=${param}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
                <Download aria-hidden /><span className="sr-only">{supplier === "No supplier set" ? "" : `${supplier} `}</span>Every line CSV
              </a>
              <a href={`/admin/export/pdf?w=${win.id}&f=${filter}&supplier=${param}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
                <FileText aria-hidden /><span className="sr-only">{supplier === "No supplier set" ? "" : `${supplier} `}</span>PDF
              </a>
            </span>
          </div>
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
        );
      })}
    </div>
  );
}
