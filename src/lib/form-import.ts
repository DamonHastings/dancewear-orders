import "server-only";
import { z } from "zod";
import { listItems, type Tx } from "./catalog";
import { db } from "./db";
import type { CatalogItem, ExtractedForm, OrderContext, RosterDancer } from "./form-match";
import { getOrCreateOrder, OrderError, type Order } from "./orders";
import { dancerName, familyLabel, listFamilies } from "./roster";
import { isEmail, normalizeEmail } from "./text";

export type FormImport = {
  id: string;
  window_id: string;
  filename: string;
  status: "review" | "imported" | "discarded";
  forms: ExtractedForm[];
  document_notes: string | null;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  created_at: Date;
  imported_at: Date | null;
  import_summary: string | null;
};

export async function createImport(input: Pick<FormImport, "window_id" | "filename" | "forms" | "document_notes" | "model" | "input_tokens" | "output_tokens">): Promise<string> {
  const [row] = await db()<{ id: string }[]>`
    insert into form_imports (window_id, filename, forms, document_notes, model, input_tokens, output_tokens)
    values (${input.window_id}, ${input.filename}, ${db().json(input.forms as never)}, ${input.document_notes}, ${input.model},
      ${input.input_tokens}, ${input.output_tokens})
    returning id`;
  return row.id;
}

export async function getImport(id: string): Promise<FormImport | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db()<FormImport[]>`select * from form_imports where id = ${id}`;
  return row ?? null;
}

export type FormImportListRow = FormImport & { imported_count: number; dismissed_count: number };

export async function listImports(windowId: string): Promise<FormImportListRow[]> {
  return db()<FormImportListRow[]>`
    select i.*,
      (select count(*)::int from form_import_results r where r.import_id = i.id and r.status = 'imported') as imported_count,
      (select count(*)::int from form_import_results r where r.import_id = i.id and r.status = 'dismissed') as dismissed_count
    from form_imports i where i.window_id = ${windowId} order by i.created_at desc limit 50`;
}

export type FormResult = {
  form_index: number;
  status: "imported" | "dismissed";
  family_id: string | null;
  order_id: string | null;
  summary: string | null;
  order_code: string | null;
  order_status: Order["status"] | null;
  created_at: Date;
};

/** What has happened to each form so far, by form index. */
export async function getResults(importId: string): Promise<Map<number, FormResult>> {
  const rows = await db()<FormResult[]>`
    select r.form_index, r.status, r.family_id, r.order_id, r.summary, o.code as order_code, o.status as order_status, r.created_at
    from form_import_results r left join orders o on o.id = r.order_id
    where r.import_id = ${importId} order by r.form_index`;
  return new Map(rows.map((r) => [r.form_index, r]));
}

/** Mark the upload done once every form has been imported or removed. */
async function closeIfDone(sql: Tx, importId: string) {
  const [row] = await sql<{ total: number; handled: number; imported: number }[]>`
    select jsonb_array_length(i.forms) as total,
      (select count(*)::int from form_import_results r where r.import_id = i.id) as handled,
      (select count(*)::int from form_import_results r where r.import_id = i.id and r.status = 'imported') as imported
    from form_imports i where i.id = ${importId}`;
  if (row && row.handled >= row.total) {
    await sql`
      update form_imports set status = ${row.imported > 0 ? "imported" : "discarded"}, imported_at = coalesce(imported_at, now()),
        import_summary = ${`${row.imported} of ${row.total} form${row.total === 1 ? "" : "s"} imported.`}
      where id = ${importId}`;
  }
}

/** Remove one form from review without importing it. */
export async function dismissForm(importId: string, index: number) {
  await db().begin(async (sql) => {
    const [imp] = await sql<FormImport[]>`select * from form_imports where id = ${importId} for update`;
    if (!imp || imp.status !== "review" || index < 0 || index >= imp.forms.length) throw new OrderError("That form can't be removed.");
    await sql`
      insert into form_import_results (import_id, form_index, status) values (${importId}, ${index}, 'dismissed')
      on conflict do nothing`;
    await closeIfDone(sql, importId);
  });
}

/** Put a removed form back into review (imported forms can't be undone here). */
export async function restoreForm(importId: string, index: number) {
  await db().begin(async (sql) => {
    const [gone] = await sql`delete from form_import_results where import_id = ${importId} and form_index = ${index} and status = 'dismissed' returning 1`;
    if (!gone) throw new OrderError("Only removed forms can be put back.");
    await sql`update form_imports set status = 'review' where id = ${importId}`;
  });
}

/** Remove every form still in review ("Discard the rest"). */
export async function discardImport(id: string) {
  await db().begin(async (sql) => {
    const [imp] = await sql<FormImport[]>`select * from form_imports where id = ${id} for update`;
    if (!imp || imp.status !== "review") return;
    for (let i = 0; i < imp.forms.length; i++) {
      await sql`insert into form_import_results (import_id, form_index, status) values (${id}, ${i}, 'dismissed') on conflict do nothing`;
    }
    await closeIfDone(sql, id);
  });
}

export async function catalogForMatching(windowId: string): Promise<CatalogItem[]> {
  return (await listItems(windowId)).map((i) => ({
    id: i.id,
    name: i.name,
    style_code: i.style_code,
    colors: i.colors,
    printed_name: i.printed_name,
    embroidery: i.embroidery,
    sizes: i.sizes.map((s) => ({ id: s.id, label: s.label, size_group: s.size_group as "youth" | "adult" })),
  }));
}

export async function rosterForMatching(): Promise<RosterDancer[]> {
  return (await listFamilies()).flatMap((f) =>
    f.dancers.map((d) => ({ id: d.id, family_id: f.id, first_name: d.first_name, last_name: d.last_name, nickname: d.nickname, team: d.team, family_label: familyLabel(f), emails: f.contacts.map((c) => c.email) })),
  );
}

/** Existing orders and lines in the window, for the review's "where this goes" and duplicate checks. */
export async function orderContext(windowId: string, label: (status: Order["status"]) => string): Promise<OrderContext> {
  const sql = db();
  const [orders, lines] = await Promise.all([
    sql<{ family_id: string; code: string; status: Order["status"] }[]>`select family_id, code, status from orders where window_id = ${windowId}`,
    sql<{ dancer_id: string; item_id: string; size_id: string | null }[]>`
      select l.dancer_id, l.item_id, l.size_id from order_lines l join orders o on o.id = l.order_id
      where o.window_id = ${windowId} and o.status <> 'cancelled'`,
  ]);
  const ctx: OrderContext = { orders: {}, lines: {} };
  for (const o of orders) ctx.orders[o.family_id] = { code: o.code, status: o.status, label: label(o.status) };
  for (const l of lines) (ctx.lines[l.dancer_id] ??= []).push({ item_id: l.item_id, size_id: l.size_id });
  return ctx;
}

// --- applying the reviewed import ---------------------------------------------------

const Line = z.object({
  include: z.boolean(),
  item_id: z.string(),
  size_id: z.string(),
  color: z.string(),
  qty: z.number().int().min(1).max(20),
  printed_name: z.string().max(30),
  embroidery: z.boolean(),
  embroidery_text: z.string().max(40),
});
const Dancer = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("existing"), dancer_id: z.string().uuid() }),
  z.object({
    mode: z.literal("new"),
    first_name: z.string(),
    last_name: z.string(),
    parent_email: z.string(),
    parent_name: z.string(),
    team: z.string(),
    family: z.string().regex(/^(new|form:\d+|[0-9a-f-]{36})$/i),
  }),
]);
export const ImportDecision = z.object({
  forms: z.array(z.object({ index: z.number().int().min(0), include: z.boolean(), pages: z.array(z.number()), dancer: Dancer, lines: z.array(Line) })),
});
export type ImportDecision = z.infer<typeof ImportDecision>;

export type ImportResult = { dancers: number; lines: number; newDancers: number; newFamilies: number; noEmailFamilies: number; skipped: string[]; summary: string };

/**
 * Add the reviewed lines to each dancer's family order. A new dancer goes to
 * the family picked in the review: a new one (with no email if the form had
 * none, to add on the roster later), an existing one, or the new family of an
 * earlier form in this import (siblings). A parent email already on the
 * roster always means that family. Orders already
 * past "changes requested" are skipped (the form stays in review). Draft
 * orders become Submitted, since a paper form is a submitted order.
 *
 * Takes any subset of the upload's forms (one, or all that are ticked).
 * Imported forms are recorded and leave the review; the rest stay. All or
 * nothing within one call.
 */
export async function applyImport(importId: string, decision: ImportDecision): Promise<ImportResult> {
  return (await db().begin(async (sql) => {
    const [imp] = await sql<FormImport[]>`select * from form_imports where id = ${importId} for update`;
    if (!imp) throw new OrderError("Import not found.");
    if (imp.status !== "review") throw new OrderError("This upload was already handled.");
    const done = await sql<{ form_index: number; family_id: string | null }[]>`
      select form_index, family_id from form_import_results where import_id = ${importId}`;
    const handled = new Set(done.map((d) => d.form_index));

    const items = await catalogForMatching(imp.window_id);
    const itemById = new Map(items.map((i) => [i.id, i]));
    const result: ImportResult = { dancers: 0, lines: 0, newDancers: 0, newFamilies: 0, noEmailFamilies: 0, skipped: [], summary: "" };
    const where = (pages: number[]) => (pages.length ? ` (page ${pages.join(", ")})` : "");

    // Families of forms already imported from this upload (earlier or in this call), for siblings to join.
    const createdFamily = new Map<number, string>(done.flatMap((d) => (d.family_id ? [[d.form_index, d.family_id] as const] : [])));
    const newFamilyIds = new Set<string>();
    const readName = (i: number) => {
      const f = imp.forms[i];
      return f ? `${f.dancer_first_name} ${f.dancer_last_name}`.trim() : "the other form";
    };

    for (const form of decision.forms) {
      const index = form.index;
      if (!form.include) continue;
      if (index >= imp.forms.length) throw new OrderError("Something was off with that import. Reload the page and try again.");
      if (handled.has(index)) throw new OrderError(`${readName(index)}${where(form.pages)} was already imported or removed. Reload the page.`);
      const lines = form.lines.filter((l) => l.include);
      if (lines.length === 0) throw new OrderError(`Tick at least one item for ${readName(index)}${where(form.pages)}, or remove the form.`);

      // Check every line against the catalog before touching anything.
      for (const l of lines) {
        const item = itemById.get(l.item_id);
        if (!item) throw new OrderError(`Pick an item for every included line${where(form.pages)}.`);
        if (l.size_id && !item.sizes.some((s) => s.id === l.size_id)) throw new OrderError(`${item.name}: that size isn't in its size run${where(form.pages)}.`);
        if (l.color && !item.colors.includes(l.color)) throw new OrderError(`${item.name}: "${l.color}" isn't one of its colors${where(form.pages)}.`);
      }

      // Who the lines are for.
      let dancer: { id: string; family_id: string; first_name: string; last_name: string };
      if (form.dancer.mode === "existing") {
        const [d] = await sql<typeof dancer[]>`select id, family_id, first_name, last_name from dancers where id = ${form.dancer.dancer_id}`;
        if (!d) throw new OrderError(`That dancer no longer exists${where(form.pages)}.`);
        dancer = d;
      } else {
        const first = form.dancer.first_name.trim();
        const last = form.dancer.last_name.trim();
        const email = normalizeEmail(form.dancer.parent_email);
        const family = form.dancer.family;
        if (!first) throw new OrderError(`Enter the new dancer's first name${where(form.pages)}.`);
        if (email && !isEmail(email)) throw new OrderError(`"${email}" doesn't look like an email${where(form.pages)}. Fix it or leave it blank.`);

        let familyId: string | null = null;
        if (family.startsWith("form:")) {
          const peer = Number(family.slice(5));
          familyId = createdFamily.get(peer) ?? null;
          if (!familyId) throw new OrderError(`${first}${where(form.pages)} shares a new family with ${readName(peer)}: import ${readName(peer)} first, or pick another family.`);
        } else if (family !== "new") {
          const [f] = await sql<{ id: string }[]>`select id from families where id = ${family}`;
          if (!f) throw new OrderError(`That family no longer exists${where(form.pages)}.`);
          familyId = f.id;
        }
        const [contact] = email ? await sql<{ family_id: string }[]>`select family_id from family_contacts where email = ${email}` : [];
        if (contact) {
          if (familyId && contact.family_id !== familyId) throw new OrderError(`${email} belongs to another family. Pick that family for ${first}${where(form.pages)}.`);
          familyId = contact.family_id;
        }
        if (!familyId) {
          const [fam] = await sql<{ id: string }[]>`insert into families default values returning id`;
          familyId = fam.id;
          newFamilyIds.add(fam.id);
          result.newFamilies++;
        }
        if (email && !contact) await sql`insert into family_contacts (family_id, email, name) values (${familyId}, ${email}, ${form.dancer.parent_name.trim() || null})`;
        const [existing] = await sql<typeof dancer[]>`
          select id, family_id, first_name, last_name from dancers
          where family_id = ${familyId} and lower(first_name) = lower(${first}) and lower(last_name) = lower(${last})`;
        if (existing) dancer = existing;
        else {
          [dancer] = await sql<typeof dancer[]>`
            insert into dancers (family_id, first_name, last_name, team, added_by)
            values (${familyId}, ${first}, ${last}, ${form.dancer.team.trim() || null}, 'admin')
            returning id, family_id, first_name, last_name`;
          result.newDancers++;
        }
      }

      const order = await getOrCreateOrder(imp.window_id, dancer.family_id, sql);
      const [locked] = await sql<Order[]>`select * from orders where id = ${order.id} for update`;
      if (!["draft", "submitted", "changes_requested"].includes(locked.status)) {
        result.skipped.push(`${dancerName(dancer)}: order #${locked.code} is already ${locked.status.replace("_", " ")}`);
        continue;
      }
      createdFamily.set(index, dancer.family_id);
      for (const l of lines) {
        const item = itemById.get(l.item_id)!;
        await sql`
          insert into order_lines (order_id, dancer_id, item_id, size_id, color, qty, printed_name, embroidery, embroidery_text, source)
          values (${order.id}, ${dancer.id}, ${item.id}, ${l.size_id || null}, ${l.color || item.colors[0] || null}, ${l.qty},
            ${item.printed_name && l.printed_name.trim() ? l.printed_name.trim() : null},
            ${item.embroidery && l.embroidery}, ${item.embroidery && l.embroidery ? l.embroidery_text.trim() || null : null}, 'family')`;
      }
      if (locked.status === "draft") await sql`update orders set status = 'submitted', submitted_at = now() where id = ${order.id}`;
      await sql`
        insert into order_events (order_id, kind, actor, body)
        values (${order.id}, 'paper_form_imported', 'admin',
          ${`${lines.length} item${lines.length === 1 ? "" : "s"} for ${dancerName(dancer)} from ${imp.filename}${where(form.pages)}`})`;
      const formSummary = `${lines.length} item${lines.length === 1 ? "" : "s"} for ${dancerName(dancer)}, order #${locked.code}`;
      await sql`
        insert into form_import_results (import_id, form_index, status, family_id, order_id, summary)
        values (${importId}, ${index}, 'imported', ${dancer.family_id}, ${order.id}, ${formSummary})`;
      result.dancers++;
      result.lines += lines.length;
    }

    if (newFamilyIds.size) {
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from families f
        where f.id = any(${[...newFamilyIds]}::uuid[]) and not exists (select 1 from family_contacts c where c.family_id = f.id)`;
      result.noEmailFamilies = row.n;
    }
    result.summary =
      `Imported ${result.lines} item${result.lines === 1 ? "" : "s"} for ${result.dancers} dancer${result.dancers === 1 ? "" : "s"}` +
      (result.newDancers ? ` (${result.newDancers} new)` : "") +
      (result.noEmailFamilies
        ? `. ${result.noEmailFamilies} new famil${result.noEmailFamilies === 1 ? "y has" : "ies have"} no parent email yet: add one on the Roster page so they can sign in`
        : "") +
      (result.skipped.length ? `. Not imported: ${result.skipped.join("; ")}` : "") +
      ".";
    await closeIfDone(sql, importId);
    return result;
  })) as ImportResult;
}
