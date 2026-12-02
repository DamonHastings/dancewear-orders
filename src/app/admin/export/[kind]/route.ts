import { isAdmin } from "@/lib/auth";
import { resolveWindow } from "@/lib/catalog";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/format";
import { NO_SUPPLIER, SUMMARY_FILTER_LABELS, SUMMARY_STATUSES, summaryLines } from "@/lib/orders";
import { summarizeBySize } from "@/lib/pricing";
import { renderSummaryPdf, type PdfSection } from "@/lib/summary-pdf";

const NO_SUPPLIER_LABEL = "No supplier set";

/**
 * Summary exports: `summary` (size totals CSV), `lines` (every line CSV) and
 * `pdf` (both, per supplier, as a printable PDF). `supplier=<name>` limits any
 * of them to one supplier ("none" = items with no supplier).
 */
export async function GET(req: Request, ctx: RouteContext<"/admin/export/[kind]">) {
  if (!(await isAdmin())) return new Response("Not found", { status: 404 });
  const { kind } = await ctx.params;
  if (!["summary", "lines", "pdf"].includes(kind)) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const win = await resolveWindow(url.searchParams.get("w") ?? undefined);
  if (!win) return new Response("No window", { status: 404 });
  const f = url.searchParams.get("f");
  const filter = f && SUMMARY_STATUSES[f] ? f : "committed";
  const statuses = SUMMARY_STATUSES[filter];
  const supplier = url.searchParams.get("supplier") || null;
  const forSupplier = (name: string | null) => supplier === null || (supplier === NO_SUPPLIER ? name === null : name === supplier);
  const sql = db();

  const fileName = (ext: string) =>
    [win.slug, supplier && (supplier === NO_SUPPLIER ? "no-supplier" : supplier), kind === "pdf" ? "supplier-summary" : kind]
      .filter(Boolean)
      .map((p) => String(p).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""))
      .join("-") + `.${ext}`;

  const totals = (await summaryLines(win.id, statuses)).filter((l) => forSupplier(l.supplier));
  const lines = kind === "summary" ? [] : await sql<Record<string, unknown>[]>`
    select o.code, o.status, coalesce(f.name, '') as family, d.first_name, d.last_name, d.team, i.name as item, i.style_code,
      s.name as supplier, z.size_group, z.label as size, l.color, l.qty, l.printed_name, l.embroidery, l.embroidery_text,
      l.unit_price_cents, l.required,
      (select string_agg(c.email, '; ') from family_contacts c where c.family_id = o.family_id) as emails
    from order_lines l
    join orders o on o.id = l.order_id join families f on f.id = o.family_id
    join dancers d on d.id = l.dancer_id join items i on i.id = l.item_id
    left join suppliers s on s.id = i.supplier_id left join item_sizes z on z.id = l.size_id
    where o.window_id = ${win.id} and o.status = any(${statuses}::text[])
      ${supplier === null ? sql`` : supplier === NO_SUPPLIER ? sql`and s.id is null` : sql`and s.name = ${supplier}`}
    order by ${supplier === null && kind === "lines" ? sql`d.last_name, d.first_name, i.sort` : sql`i.sort, z.size_group desc, z.sort, d.last_name, d.first_name`}`;

  if (kind === "pdf") {
    // One section per supplier, in the order the Summary page shows them.
    const names = [...new Set(totals.map((t) => t.supplier ?? NO_SUPPLIER_LABEL))];
    if (supplier && names.length === 0) names.push(supplier === NO_SUPPLIER ? NO_SUPPLIER_LABEL : supplier);
    const sections: PdfSection[] = names.map((name) => ({
      supplier: name,
      totals: totals.filter((t) => (t.supplier ?? NO_SUPPLIER_LABEL) === name),
      lines: lines
        .filter((l) => ((l.supplier as string | null) ?? NO_SUPPLIER_LABEL) === name)
        .map((l) => ({
          order: String(l.code),
          dancer: `${l.first_name} ${l.last_name}`.trim(),
          item: String(l.item),
          size_group: (l.size_group as string | null) ?? null,
          size: (l.size as string | null) ?? null,
          color: (l.color as string | null) ?? null,
          qty: Number(l.qty),
          printed_name: (l.printed_name as string | null) || null,
          embroidery: l.embroidery ? `Emb: ${(l.embroidery_text as string | null) || "yes"}` : null,
        })),
    }));
    const pdf = await renderSummaryPdf({
      orgName: config.orgName,
      windowTitle: win.title,
      filterLabel: SUMMARY_FILTER_LABELS[filter],
      generatedAt: new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: config.timeZone }),
      sections,
    });
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName("pdf")}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  let rows: unknown[][];
  if (kind === "summary") {
    const suppliers = new Map(totals.map((l) => [l.item, l.supplier ?? ""]));
    rows = [["Supplier", "Item", "Youth/Adult", "Size", "Qty"]];
    for (const it of summarizeBySize(totals)) {
      for (const s of it.sizes) rows.push([suppliers.get(it.item), it.item, s.group === "adult" ? "Adult" : s.group === "youth" ? "Youth" : "", s.label, s.qty]);
    }
  } else {
    rows = [["Order", "Status", "Family", "Emails", "Dancer first", "Dancer last", "Team", "Item", "Style", "Supplier", "Youth/Adult", "Size", "Color", "Qty", "Printed name", "Embroidery", "Unit price", "Required"]];
    for (const l of lines) {
      rows.push([l.code, l.status, l.family, l.emails, l.first_name, l.last_name, l.team, l.item, l.style_code, l.supplier,
        l.size_group, l.size, l.color, l.qty, l.printed_name, l.embroidery ? l.embroidery_text || "yes" : "",
        l.unit_price_cents == null ? "" : (Number(l.unit_price_cents) / 100).toFixed(2), l.required ? "yes" : ""]);
    }
  }
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName("csv")}"`,
      "Cache-Control": "no-store",
    },
  });
}
