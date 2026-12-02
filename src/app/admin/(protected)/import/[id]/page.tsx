import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FormImportReview } from "@/components/FormImportReview";
import { buttonClass, Notice } from "@/components/ui";
import { getWindow } from "@/lib/catalog";
import { catalogForMatching, getImport, orderContext, rosterForMatching } from "@/lib/form-import";
import { buildReview } from "@/lib/form-match";
import { applyImportAction, discardImportAction } from "../../../actions";
import { Flash } from "../../../shared";

export default async function ImportReviewPage(props: PageProps<"/admin/import/[id]">) {
  await connection();
  const { id } = await props.params;
  const { msg } = await props.searchParams;
  const imp = await getImport(id);
  if (!imp) notFound();
  const win = await getWindow(imp.window_id);
  if (!win) notFound();

  const header = (
    <>
      <Flash message={msg} />
      <Link href={`/admin/import?w=${win.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">← Import paper forms</Link>
      <h1 className="text-2xl font-semibold tracking-tight">{imp.filename}</h1>
      <p className="-mt-3 text-sm text-muted">
        {win.title} · {imp.forms.length} form{imp.forms.length === 1 ? "" : "s"} read by Claude
      </p>
    </>
  );

  if (imp.status !== "review") {
    return (
      <div className="space-y-4">
        {header}
        <Notice tone={imp.status === "imported" ? "ok" : "warn"}>
          {imp.status === "imported" ? imp.import_summary ?? "Imported." : "This upload was discarded."}
        </Notice>
        {imp.status === "imported" && <Link href={`/admin?w=${win.id}&s=submitted`} className={buttonClass({ variant: "secondary", size: "sm" })}>See orders needing review</Link>}
      </div>
    );
  }

  const [items, roster, ctx] = await Promise.all([
    catalogForMatching(win.id),
    rosterForMatching(),
    orderContext(win.id, (s) => s.replace("_", " ")),
  ]);
  const review = buildReview(imp.forms, items, roster, ctx);
  const counts = { exact: 0, likely: 0, none: 0 };
  for (const r of review) counts[r.match]++;

  return (
    <div className="space-y-4">
      {header}
      <Notice>
        Check each form against the paper before importing: names, sizes, and anything marked in orange. Unticked forms and lines are
        left out. Imported items are added to the family&apos;s order, which moves to Needs review.
      </Notice>
      <p className="text-sm">
        <strong>{review.length} dancer{review.length === 1 ? "" : "s"}</strong> in this PDF: {counts.exact} on the roster, {counts.likely} likely
        match{counts.likely === 1 ? "" : "es"} to check, {counts.none} not on the roster. Each dancer&apos;s items go to their own family&apos;s
        order; siblings share one.
      </p>
      {imp.document_notes && <Notice>About the PDF: {imp.document_notes}</Notice>}
      <form action={discardImportAction} className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <input type="hidden" name="id" value={imp.id} />
        Wrong file, or too many mistakes?
        <button className={buttonClass({ variant: "secondary", size: "sm" })}>Discard this upload</button>
      </form>
      <FormImportReview importId={imp.id} initial={review} items={items} roster={roster} orders={ctx} apply={applyImportAction} />
    </div>
  );
}
