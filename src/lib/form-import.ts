import "server-only";
import { z } from "zod";
import { listItems } from "./catalog";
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

export async function listImports(windowId: string): Promise<FormImport[]> {
  return db()<FormImport[]>`select * from form_imports where window_id = ${windowId} order by created_at desc limit 50`;
}

export async function discardImport(id: string) {
  await db()`update form_imports set status = 'discarded' where id = ${id} and status = 'review'`;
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
    f.dancers.map((d) => ({ id: d.id, family_id: f.id, first_name: d.first_name, last_name: d.last_name, team: d.team, family_label: familyLabel(f), emails: f.contacts.map((c) => c.email) })),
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
  forms: z.array(z.object({ include: z.boolean(), pages: z.array(z.number()), dancer: Dancer, lines: z.array(Line) })),
});
export type ImportDecision = z.infer<typeof ImportDecision>;

export type ImportResult = { dancers: number; lines: number; newDancers: number; newFamilies: number; noEmailFamilies: number; skipped: string[] };

/**
 * Add the reviewed lines to each dancer's family order. A new dancer goes to
 * the family picked in the review: a new one (with no email if the form had
 * none, to add on the roster later), an existing one, or the new family of an
 * earlier form in this import (siblings). A parent email already on the
 * roster always means that family. Orders already
 * past "changes requested" are skipped. Draft orders become Submitted, since
 * a paper form is a submitted order. All or nothing.
 */
export async function applyImport(importId: string, decision: ImportDecision): Promise<ImportResult> {
  return (await db().begin(async (sql) => {
    const [imp] = await sql<FormImport[]>`select * from form_imports where id = ${importId} for update`;
    if (!imp) throw new OrderError("Import not found.");
    if (imp.status !== "review") throw new OrderError("This import was already handled.");

    const items = await catalogForMatching(imp.window_id);
    const itemById = new Map(items.map((i) => [i.id, i]));
    const result: ImportResult = { dancers: 0, lines: 0, newDancers: 0, newFamilies: 0, noEmailFamilies: 0, skipped: [] };
    const where = (pages: number[]) => (pages.length ? ` (page ${pages.join(", ")})` : "");

    // Families created by this import, by form index, for siblings to join.
    const createdFamily = new Map<number, string>();

    for (const [index, form] of decision.forms.entries()) {
      if (!form.include) continue;
      const lines = form.lines.filter((l) => l.include);
      if (lines.length === 0) continue;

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
          familyId = createdFamily.get(Number(family.slice(5))) ?? null;
          if (!familyId) throw new OrderError(`${first}${where(form.pages)} is grouped with a form that isn't being imported as a new family. Pick a family.`);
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
          result.newFamilies++;
        }
        if (email && !contact) await sql`insert into family_contacts (family_id, email, name) values (${familyId}, ${email}, ${form.dancer.parent_name.trim() || null})`;
        if (family === "new") createdFamily.set(index, familyId);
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
      for (const l of lines) {
        const item = itemById.get(l.item_id)!;
        await sql`
          insert into order_lines (order_id, dancer_id, item_id, size_id, color, qty, printed_name, embroidery, embroidery_text, source)
          values (${order.id}, ${dancer.id}, ${item.id}, ${l.size_id || null}, ${l.color || null}, ${l.qty},
            ${item.printed_name && l.printed_name.trim() ? l.printed_name.trim() : null},
            ${item.embroidery && l.embroidery}, ${item.embroidery && l.embroidery ? l.embroidery_text.trim() || null : null}, 'family')`;
      }
      if (locked.status === "draft") await sql`update orders set status = 'submitted', submitted_at = now() where id = ${order.id}`;
      await sql`
        insert into order_events (order_id, kind, actor, body)
        values (${order.id}, 'paper_form_imported', 'admin',
          ${`${lines.length} item${lines.length === 1 ? "" : "s"} for ${dancerName(dancer)} from ${imp.filename}${where(form.pages)}`})`;
      result.dancers++;
      result.lines += lines.length;
    }

    if (createdFamily.size || result.newFamilies) {
      const ids = [...new Set(createdFamily.values())];
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from families f
        where f.id = any(${ids}::uuid[]) and not exists (select 1 from family_contacts c where c.family_id = f.id)`;
      result.noEmailFamilies = row.n;
    }
    const summary =
      `Imported ${result.lines} item${result.lines === 1 ? "" : "s"} for ${result.dancers} dancer${result.dancers === 1 ? "" : "s"}` +
      (result.newDancers ? ` (${result.newDancers} new)` : "") +
      (result.noEmailFamilies
        ? `. ${result.noEmailFamilies} new famil${result.noEmailFamilies === 1 ? "y has" : "ies have"} no parent email yet: add one on the Roster page so they can sign in`
        : "") +
      (result.skipped.length ? `. Skipped: ${result.skipped.join("; ")}` : "") +
      ".";
    await sql`update form_imports set status = 'imported', imported_at = now(), import_summary = ${summary} where id = ${importId}`;
    return result;
  })) as ImportResult;
}
