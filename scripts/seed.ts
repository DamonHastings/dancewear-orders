// Seeds suppliers and an order window with the paper form's catalog.
// --reset wipes everything first (local dev only); --demo adds sample families.
import { FORM_ITEMS, SUPPLIERS } from "../db/catalog";
import { createItem, createWindow, listWindows } from "../src/lib/catalog";
import { db } from "../src/lib/db";
import { importRoster, parseRosterCsv } from "../src/lib/roster";

async function main() {
  const sql = db();
  if (process.argv.includes("--reset")) {
    await sql`truncate order_events, order_lines, orders, supplier_submissions, item_sizes, items, order_windows, dancers, family_contacts, families, suppliers, login_tokens, rate_limits cascade`;
    console.log("reset");
  }
  for (const s of SUPPLIERS) {
    await sql`insert into suppliers (name, submit_method, notes) values (${s.name}, ${s.submit_method}, ${s.notes}) on conflict (name) do nothing`;
  }
  const suppliers = new Map((await sql<{ id: string; name: string }[]>`select id, name from suppliers`).map((s) => [s.name, s.id]));

  if ((await listWindows()).length === 0) {
    const w = await createWindow({ slug: "fall-2026", title: "Fall 2026 dancewear", status: "open", closes_at: null, notes: null });
    for (const [i, it] of FORM_ITEMS.entries()) {
      await createItem(
        w.id,
        {
          name: it.name, style_code: it.style_code ?? null, supplier_id: it.supplier ? suppliers.get(it.supplier) ?? null : null,
          supplier_url: null, image_url: null, colors: it.colors ?? [], price_cents: 0, cost_cents: 0,
          printed_name: Boolean(it.printed_name), printed_name_fee_cents: 0, embroidery: true, embroidery_fee_cents: 0, // any item can be embroidered
          sort: i * 10, active: true,
        },
        { youth: it.youth, adult: it.adult },
      );
    }
    console.log(`created window "${w.title}" with ${FORM_ITEMS.length} items`);
  }

  if (process.argv.includes("--demo")) {
    const { rows } = parseRosterCsv(
      "dancer_first,dancer_last,parent_email,team,parent_name\n" +
        "Maya,Rodriguez,maria.rodriguez@example.com,Competition,Maria Rodriguez\n" +
        "Sofia,Rodriguez,maria.rodriguez@example.com;carlos.rodriguez@example.com,Junior,Maria Rodriguez\n" +
        "Ava,Chen,linda.chen@example.com,Competition,Linda Chen\n",
    );
    console.log("demo roster:", await importRoster(rows));
  }
}

main().finally(() => db().end());
