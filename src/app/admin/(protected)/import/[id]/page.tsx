import { CheckCircle2, MinusCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FormImportReview } from "@/components/FormImportReview";
import { buttonClass, Card, Notice, PageHeader } from "@/components/ui";
import { getWindow } from "@/lib/catalog";
import { catalogForMatching, getImport, getResults, orderContext, rosterForMatching } from "@/lib/form-import";
import { buildReview } from "@/lib/form-match";
import { applyImportAction, discardImportAction, dismissFormAction, restoreFormAction } from "../../../actions";
import { Flash, StatusBadge } from "../../../shared";

export default async function ImportReviewPage(props: PageProps<"/admin/import/[id]">) {
  await connection();
  const { id } = await props.params;
  const { msg } = await props.searchParams;
  const imp = await getImport(id);
  if (!imp) notFound();
  const win = await getWindow(imp.window_id);
  if (!win) notFound();

  const [items, roster, ctx, results] = await Promise.all([
    catalogForMatching(win.id),
    rosterForMatching(),
    orderContext(win.id, (s) => s.replace("_", " ")),
    getResults(imp.id),
  ]);

  // Every form is matched, then the ones already imported or removed drop out of the review.
  const review = buildReview(imp.forms, items, roster, ctx);
  const remaining = review.filter((r) => !results.has(r.index));
  for (const r of remaining) {
    // A sibling grouped with a form that's already imported joins that family; one that was removed starts its own.
    if (r.dancer.mode === "new" && r.dancer.family.startsWith("form:")) {
      const peer = results.get(Number(r.dancer.family.slice(5)));
      if (peer) r.dancer = { ...r.dancer, family: peer.status === "imported" && peer.family_id ? peer.family_id : "new" };
    }
  }
  const handled = review.filter((r) => results.has(r.index));
  const importedCount = handled.filter((r) => results.get(r.index)!.status === "imported").length;
  const counts = { exact: 0, likely: 0, none: 0 };
  for (const r of remaining) counts[r.match]++;
  const pages = (p: number[]) => (p.length ? `Page ${p.join(", ")}` : "");

  return (
    <div className="space-y-5">
      <Flash message={msg} />
      <Link href={`/admin/import?w=${win.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">← Import paper forms</Link>
      <PageHeader
        title={imp.filename}
        description={`${win.title} · ${imp.forms.length} form${imp.forms.length === 1 ? "" : "s"} read by Claude · ${importedCount} imported · ${remaining.length} to review`}
        actions={
          remaining.length > 0 && (
            <form action={discardImportAction}>
              <input type="hidden" name="id" value={imp.id} />
              <button className={buttonClass({ variant: "secondary" })}>Discard the rest</button>
            </form>
          )
        }
      />

      {remaining.length === 0 ? (
        <Notice tone={importedCount ? "ok" : "warn"}>
          {importedCount ? `All done: ${importedCount} of ${imp.forms.length} forms imported.` : "This upload was discarded. Nothing was imported."}{" "}
          {importedCount > 0 && <Link href={`/admin?w=${win.id}&s=submitted`} className="font-semibold underline">See orders needing review</Link>}
        </Notice>
      ) : (
        <>
          <Notice>
            Check each form against the paper: names, sizes, and anything marked in orange. Import forms one at a time with their own{" "}
            <strong>Import</strong> button, or tick several and import them together. Imported forms leave this list and their items are
            added to the family&apos;s order, which moves to Needs review.
          </Notice>
          <p className="text-sm">
            <strong>{remaining.length} dancer{remaining.length === 1 ? "" : "s"}</strong> to review: {counts.exact} on the roster, {counts.likely} likely
            match{counts.likely === 1 ? "" : "es"} to check, {counts.none} not on the roster. Each dancer&apos;s items go to their own family&apos;s
            order; siblings share one.
          </p>
          {imp.document_notes && <Notice>About the PDF: {imp.document_notes}</Notice>}
          <FormImportReview
            // Remount when the set of forms changes, so imported ones disappear.
            key={remaining.map((r) => r.index).join(",")}
            importId={imp.id}
            initial={remaining}
            items={items}
            roster={roster}
            orders={ctx}
            apply={applyImportAction}
            dismiss={dismissFormAction}
          />
        </>
      )}

      {handled.length > 0 && (
        <section aria-label="Already handled">
          <h2 className="mb-1 text-base font-semibold">Already handled ({handled.length})</h2>
          <p className="mb-3 text-sm text-muted">Imported forms link to the order they went into, with its status now. Removed forms can be put back for review.</p>
          <Card className="divide-y divide-line">
            {handled.map((r) => {
              const res = results.get(r.index)!;
              const imported = res.status === "imported";
              return (
                <div key={r.index} className="px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    {imported ? <CheckCircle2 className="size-4 text-ok" aria-hidden /> : <MinusCircle className="size-4 text-subtle" aria-hidden />}
                    <span className="font-medium">{r.read_name}</span>
                    <span className="text-muted">{pages(r.pages)}</span>
                    <span className={imported ? "text-ok" : "text-muted"}>{imported ? "Imported" : "Removed"}</span>
                    {res.summary && <span className="text-muted">{res.summary}</span>}
                    <span className="ml-auto flex items-center gap-2">
                      {res.order_status && <StatusBadge status={res.order_status} />}
                      {res.order_id && (
                        <Link href={`/admin/orders/${res.order_id}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
                          Open order{res.order_code ? ` #${res.order_code}` : ""}
                        </Link>
                      )}
                      {imported && !res.order_id && <span className="text-xs text-muted">Order not found</span>}
                      {!imported && (
                        <form action={restoreFormAction}>
                          <input type="hidden" name="id" value={imp.id} />
                          <input type="hidden" name="index" value={r.index} />
                          <button className={buttonClass({ variant: "secondary", size: "sm" })} aria-label={`Put back ${r.read_name}`}>Put back</button>
                        </form>
                      )}
                    </span>
                  </div>
                  <details className="mt-2 pl-7">
                    <summary className="cursor-pointer text-xs font-medium text-muted hover:text-ink">What Claude read ({r.lines.length} item{r.lines.length === 1 ? "" : "s"})</summary>
                    <ul className="mt-2 space-y-1 text-[13px] text-ink/80">
                      {r.lines.length === 0 && <li className="text-muted">No items marked.</li>}
                      {r.lines.map((l, li) => (
                        <li key={li}>
                          {l.read_as}
                          {l.warnings.length > 0 && <span className="text-xs text-warn"> · {l.warnings.join(" · ")}</span>}
                        </li>
                      ))}
                      {r.notes && <li className="text-muted">Note on the form: {r.notes}</li>}
                    </ul>
                  </details>
                </div>
              );
            })}
          </Card>
        </section>
      )}
    </div>
  );
}
