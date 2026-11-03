import { isAdmin } from "@/lib/auth";
import { resolveWindow } from "@/lib/catalog";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/format";
import { SUMMARY_STATUSES, summaryLines } from "@/lib/orders";
import { summarizeBySize } from "@/lib/pricing";

export async function GET(req: Request, ctx: RouteContext<"/admin/export/[kind]">) {
  if (!(await isAdmin())) return new Response("Not found", { status: 404 });
  const { kind } = await ctx.params;
  const url = new URL(req.url);
  const win = await resolveWindow(url.searchParams.get("w") ?? undefined);
  if (!win) return new Response("No window", { status: 404 });
  const statuses = SUMMARY_STATUSES[url.searchParams.get("f") ?? "committed"] ?? SUMMARY_STATUSES.committed;

  let rows: unknown[][];
  if (kind === "summary") {
    const lines = await summaryLines(win.id, statuses);
    const suppliers = new Map(lines.map((l) => [l.item, l.supplier ?? ""]));
    rows = [["Supplier", "Item", "Youth/Adult", "Size", "Qty"]];
    for (const it of summarizeBySize(lines)) {
      for (const s of it.sizes) rows.push([suppliers.get(it.item), it.item, s.group === "adult" ? "Adult" : s.group === "youth" ? "Youth" : "", s.label, s.qty]);
    }
  } else if (kind === "lines") {
    const lines = await db()<Record<string, unknown>[]>`
      select o.code, o.status, coalesce(f.name, '') as family, d.first_name, d.last_name, d.team, i.name as item, i.style_code,
        s.name as supplier, z.size_group, z.label as size, l.color, l.qty, l.printed_name, l.embroidery, l.embroidery_text,
        l.unit_price_cents, l.required,
        (select string_agg(c.email, '; ') from family_contacts c where c.family_id = o.family_id) as emails
      from order_lines l
      join orders o on o.id = l.order_id join families f on f.id = o.family_id
      join dancers d on d.id = l.dancer_id join items i on i.id = l.item_id
      left join suppliers s on s.id = i.supplier_id left join item_sizes z on z.id = l.size_id
      where o.window_id = ${win.id} and o.status = any(${statuses}::text[])
      order by d.last_name, d.first_name, i.sort`;
    rows = [["Order", "Status", "Family", "Emails", "Dancer first", "Dancer last", "Team", "Item", "Style", "Supplier", "Youth/Adult", "Size", "Color", "Qty", "Printed name", "Embroidery", "Unit price", "Required"]];
    for (const l of lines) {
      rows.push([l.code, l.status, l.family, l.emails, l.first_name, l.last_name, l.team, l.item, l.style_code, l.supplier,
        l.size_group, l.size, l.color, l.qty, l.printed_name, l.embroidery ? l.embroidery_text || "yes" : "",
        l.unit_price_cents == null ? "" : (Number(l.unit_price_cents) / 100).toFixed(2), l.required ? "yes" : ""]);
    }
  } else {
    return new Response("Not found", { status: 404 });
  }
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${win.slug}-${kind}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
