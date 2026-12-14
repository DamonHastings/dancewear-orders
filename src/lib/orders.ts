import "server-only";
import { type Tx } from "./catalog";
import { config } from "./config";
import { db } from "./db";
import { canTransition, familyCanEdit, randomOrderCode, salesTax, type OrderStatus, type SummaryLine } from "./pricing";

export class OrderError extends Error {}

export type Order = {
  id: string;
  window_id: string;
  family_id: string;
  code: string;
  status: OrderStatus;
  /** Includes tax_cents. */
  total_cents: number;
  tax_cents: number;
  /** Left out of "Send all for approval". */
  on_hold: boolean;
  admin_note: string | null;
  family_note: string | null;
  submitted_at: Date | null;
  quoted_at: Date | null;
  approved_at: Date | null;
  approver_name: string | null;
  billed_at: Date | null;
  paid_at: Date | null;
  payment_method: "venmo_manual" | "paypal_link" | "other" | null;
  payment_ref: string | null;
  created_at: Date;
};

export type OrderLine = {
  id: string;
  order_id: string;
  dancer_id: string;
  dancer_first: string;
  dancer_last: string;
  item_id: string;
  item_name: string;
  style_code: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  item_colors: string[];
  item_printed_name: boolean;
  item_embroidery: boolean;
  size_id: string | null;
  size_label: string | null;
  size_group: "youth" | "adult" | null;
  size_sort: number | null;
  color: string | null;
  qty: number;
  printed_name: string | null;
  embroidery: boolean;
  embroidery_text: string | null;
  unit_price_cents: number | null;
  catalog_unit_cents: number;
  source: "family" | "studio";
  required: boolean;
  supplier_submission_id: string | null;
};

export type OrderEvent = { id: string; kind: string; actor: "family" | "admin" | "system"; body: string | null; created_at: Date };

export type LineInput = {
  id?: string;
  dancer_id: string;
  item_id: string;
  size_id: string | null;
  color: string | null;
  qty: number;
  printed_name: string | null;
  embroidery: boolean;
  embroidery_text: string | null;
};

export type AdminLineInput = LineInput & { unit_price_cents: number | null; required: boolean };

// --- reads ---------------------------------------------------------------------

const LINE_SELECT = (sql: Tx) => sql`
  select l.*, d.first_name as dancer_first, d.last_name as dancer_last,
    i.name as item_name, i.style_code, i.supplier_id, s.name as supplier_name, i.colors as item_colors,
    i.printed_name as item_printed_name, i.embroidery as item_embroidery,
    z.label as size_label, z.size_group, z.sort as size_sort,
    (coalesce(z.price_cents, i.price_cents)
      + case when i.printed_name and coalesce(btrim(l.printed_name), '') <> '' then i.printed_name_fee_cents else 0 end
      + case when i.embroidery and l.embroidery then i.embroidery_fee_cents else 0 end)::int as catalog_unit_cents
  from order_lines l
  join dancers d on d.id = l.dancer_id
  join items i on i.id = l.item_id
  left join suppliers s on s.id = i.supplier_id
  left join item_sizes z on z.id = l.size_id`;

export async function getOrder(id: string): Promise<Order | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [o] = await db()<Order[]>`select * from orders where id = ${id}`;
  return o ?? null;
}

export async function getOrderForFamily(windowId: string, familyId: string): Promise<Order | null> {
  const [o] = await db()<Order[]>`select * from orders where window_id = ${windowId} and family_id = ${familyId}`;
  return o ?? null;
}

export async function getOrCreateOrder(windowId: string, familyId: string, tx?: Tx): Promise<Order> {
  const sql = tx ?? db();
  for (let attempt = 0; attempt < 10; attempt++) {
    const [created] = await sql<Order[]>`
      insert into orders (window_id, family_id, code) values (${windowId}, ${familyId}, ${randomOrderCode()})
      on conflict do nothing returning *`;
    if (created) return created;
    const [existing] = await sql<Order[]>`select * from orders where window_id = ${windowId} and family_id = ${familyId}`;
    if (existing) return existing;
    // otherwise the random code collided; try another
  }
  throw new Error("Could not create order");
}

export async function getLines(orderId: string): Promise<OrderLine[]> {
  const sql = db();
  return sql<OrderLine[]>`
    ${LINE_SELECT(sql)} where l.order_id = ${orderId}
    order by d.first_name, i.sort, i.name, z.size_group desc, z.sort`;
}

export async function getEvents(orderId: string): Promise<OrderEvent[]> {
  return db()<OrderEvent[]>`select id, kind, actor, body, created_at from order_events where order_id = ${orderId} order by created_at`;
}

async function addEvent(sql: Tx, orderId: string, kind: string, actor: OrderEvent["actor"], body: string | null = null) {
  await sql`insert into order_events (order_id, kind, actor, body) values (${orderId}, ${kind}, ${actor}, ${body})`;
}

export async function logEvent(orderId: string, kind: string, actor: OrderEvent["actor"], body: string | null = null) {
  await addEvent(db(), orderId, kind, actor, body);
}

async function lockOrder(sql: Tx, orderId: string): Promise<Order> {
  const [o] = await sql<Order[]>`select * from orders where id = ${orderId} for update`;
  if (!o) throw new OrderError("Order not found.");
  return o;
}

// --- validation ----------------------------------------------------------------

type ItemRow = { id: string; window_id: string; active: boolean; colors: string[]; printed_name: boolean; embroidery: boolean };

async function validateLines(sql: Tx, order: Order, lines: LineInput[], opts: { allowInactive: boolean }) {
  const dancerIds = [...new Set(lines.map((l) => l.dancer_id))];
  const itemIds = [...new Set(lines.map((l) => l.item_id))];
  const dancers = await sql<{ id: string }[]>`select id from dancers where family_id = ${order.family_id} and id = any(${dancerIds}::uuid[])`;
  if (dancers.length !== dancerIds.length) throw new OrderError("One of those dancers isn't in this family.");
  const items = await sql<ItemRow[]>`select id, window_id, active, colors, printed_name, embroidery from items where id = any(${itemIds}::uuid[])`;
  const byId = new Map(items.map((i) => [i.id, i]));
  const sizeIds = lines.map((l) => l.size_id).filter((s): s is string => Boolean(s));
  const sizes = sizeIds.length
    ? await sql<{ id: string; item_id: string }[]>`select id, item_id from item_sizes where id = any(${sizeIds}::uuid[])`
    : [];
  const sizeItem = new Map(sizes.map((s) => [s.id, s.item_id]));
  for (const l of lines) {
    const item = byId.get(l.item_id);
    if (!item || item.window_id !== order.window_id) throw new OrderError("That item isn't part of this order form.");
    if (!item.active && !opts.allowInactive) throw new OrderError("That item is no longer available.");
    if (l.size_id && sizeItem.get(l.size_id) !== l.item_id) throw new OrderError("That size doesn't belong to the item.");
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 20) throw new OrderError("Quantity must be between 1 and 20.");
    if (l.color && !item.colors.includes(l.color)) throw new OrderError("That color isn't available.");
    if (!l.color) l.color = item.colors[0] ?? null; // no color picked: the item's first (or only) color
    if (!item.printed_name) l.printed_name = null;
    if (!item.embroidery) { l.embroidery = false; l.embroidery_text = null; }
    l.printed_name = l.printed_name?.trim().slice(0, 30) || null;
    l.embroidery_text = l.embroidery ? l.embroidery_text?.trim().slice(0, 40) || null : null;
  }
}

function sameCustomization(a: { size_id: string | null; color: string | null; qty: number; printed_name: string | null; embroidery: boolean; embroidery_text: string | null }, b: LineInput) {
  return a.size_id === b.size_id && a.color === b.color && a.qty === b.qty && a.printed_name === b.printed_name
    && a.embroidery === b.embroidery && a.embroidery_text === b.embroidery_text;
}

type StoredLine = { id: string; dancer_id: string; item_id: string; size_id: string | null; color: string | null; qty: number; printed_name: string | null; embroidery: boolean; embroidery_text: string | null; source: string; required: boolean };

// --- family actions --------------------------------------------------------------

/**
 * Replace the family's selections. Required studio items can't be removed or
 * moved to another item/dancer, only sized and customized. Any changed line
 * loses its price so the studio re-prices it.
 */
export async function saveFamilyLines(orderId: string, familyId: string, input: LineInput[]): Promise<void> {
  await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (order.family_id !== familyId) throw new OrderError("Order not found.");
    if (!familyCanEdit(order.status)) throw new OrderError("This order can't be changed right now.");
    const lines = input.map((l) => ({ ...l }));
    await validateLines(sql, order, lines, { allowInactive: false });

    const stored = await sql<StoredLine[]>`select * from order_lines where order_id = ${orderId}`;
    const storedById = new Map(stored.map((s) => [s.id, s]));
    const keptIds = new Set(lines.map((l) => l.id).filter(Boolean));
    for (const s of stored) {
      if (s.required && !keptIds.has(s.id)) throw new OrderError("Required studio items can't be removed.");
    }
    const removable = stored.filter((s) => !keptIds.has(s.id)).map((s) => s.id);
    if (removable.length) await sql`delete from order_lines where id = any(${removable}::uuid[])`;

    for (const l of lines) {
      const prev = l.id ? storedById.get(l.id) : undefined;
      if (prev) {
        if (prev.dancer_id !== l.dancer_id || prev.item_id !== l.item_id) throw new OrderError("Studio items can't be moved.");
        if (sameCustomization(prev, l)) continue;
        await sql`
          update order_lines set size_id = ${l.size_id}, color = ${l.color}, qty = ${l.qty}, printed_name = ${l.printed_name},
            embroidery = ${l.embroidery}, embroidery_text = ${l.embroidery_text}, unit_price_cents = null
          where id = ${prev.id}`;
      } else {
        await sql`
          insert into order_lines (order_id, dancer_id, item_id, size_id, color, qty, printed_name, embroidery, embroidery_text, source)
          values (${orderId}, ${l.dancer_id}, ${l.item_id}, ${l.size_id}, ${l.color}, ${l.qty}, ${l.printed_name},
            ${l.embroidery}, ${l.embroidery_text}, 'family')`;
      }
    }
  });
}

/** Problems that block submitting (or quoting) an order. */
export async function orderProblems(orderId: string): Promise<string[]> {
  const lines = await getLines(orderId);
  const problems: string[] = [];
  if (lines.length === 0) problems.push("Add at least one item.");
  for (const l of lines) {
    const who = `${l.dancer_first}'s ${l.item_name}`;
    if (!l.size_id) problems.push(`Pick a size for ${who}.`);
    if (l.item_colors.length > 0 && !l.color) problems.push(`Pick a color for ${who}.`);
  }
  return [...new Set(problems)];
}

export async function submitOrder(orderId: string, familyId: string): Promise<void> {
  const problems = await orderProblems(orderId);
  if (problems.length) throw new OrderError(problems[0]);
  await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (order.family_id !== familyId) throw new OrderError("Order not found.");
    if (!canTransition("submit", order.status)) throw new OrderError("This order was already submitted.");
    await sql`update orders set status = 'submitted', submitted_at = now() where id = ${orderId}`;
    await addEvent(sql, orderId, order.status === "changes_requested" ? "resubmitted" : "submitted", "family");
  });
}

export async function requestChanges(orderId: string, familyId: string, message: string): Promise<void> {
  await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (order.family_id !== familyId) throw new OrderError("Order not found.");
    if (!canTransition("requestChanges", order.status)) throw new OrderError("This order can't be changed right now.");
    await sql`update orders set status = 'changes_requested' where id = ${orderId}`;
    await addEvent(sql, orderId, "changes_requested", "family", message.trim().slice(0, 2000) || null);
  });
}

/**
 * The family approves the prices, which also bills the order: there's no studio
 * step in between. The caller emails the bill (notifyApproved).
 */
export async function approveOrder(orderId: string, familyId: string, approverName: string): Promise<void> {
  const name = approverName.trim();
  if (!name) throw new OrderError("Type your name to approve.");
  await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (order.family_id !== familyId) throw new OrderError("Order not found.");
    if (!canTransition("approve", order.status)) throw new OrderError("This order isn't waiting for approval.");
    await sql`
      update orders set status = 'billed', approved_at = now(), billed_at = now(), approver_name = ${name.slice(0, 100)}
      where id = ${orderId}`;
    await addEvent(sql, orderId, "approved", "family", `Approved by ${name}`);
    await addEvent(sql, orderId, "billed", "system", "Billed automatically on approval");
  });
}

// --- admin actions ---------------------------------------------------------------

/**
 * The studio submits an order it started (or one a family never submitted), so it
 * waits in Needs review and goes out with "Send all for approval". No email.
 */
export async function adminSubmitOrder(orderId: string): Promise<void> {
  const problems = await orderProblems(orderId);
  if (problems.length) throw new OrderError(problems[0]);
  await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (order.status !== "draft") throw new OrderError("This order was already submitted.");
    await sql`update orders set status = 'submitted', submitted_at = now() where id = ${orderId}`;
    await addEvent(sql, orderId, "studio_submitted", "admin");
  });
}

/** Admin edit of every line, including price overrides and the required flag. */
export async function adminSaveLines(orderId: string, input: AdminLineInput[]): Promise<void> {
  await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (!["draft", "submitted", "quoted", "changes_requested", "approved"].includes(order.status)) {
      throw new OrderError("Lines can't be edited once an order is billed.");
    }
    const lines = input.map((l) => ({ ...l }));
    await validateLines(sql, order, lines, { allowInactive: true });
    const keep = lines.map((l) => l.id).filter(Boolean) as string[];
    await sql`delete from order_lines where order_id = ${orderId} and not (id = any(${keep}::uuid[]))`;
    for (const l of lines) {
      if (l.id) {
        await sql`
          update order_lines set size_id = ${l.size_id}, color = ${l.color}, qty = ${l.qty}, printed_name = ${l.printed_name},
            embroidery = ${l.embroidery}, embroidery_text = ${l.embroidery_text}, unit_price_cents = ${l.unit_price_cents},
            required = ${l.required}
          where id = ${l.id} and order_id = ${orderId}`;
      } else {
        await sql`
          insert into order_lines (order_id, dancer_id, item_id, size_id, color, qty, printed_name, embroidery, embroidery_text,
            unit_price_cents, source, required)
          values (${orderId}, ${l.dancer_id}, ${l.item_id}, ${l.size_id}, ${l.color}, ${l.qty}, ${l.printed_name}, ${l.embroidery},
            ${l.embroidery_text}, ${l.unit_price_cents}, 'studio', ${l.required})`;
      }
    }
    if (order.status === "approved") {
      // Changing an approved order sends it back for approval.
      await sql`update orders set status = 'quoted', approved_at = null, approver_name = null where id = ${orderId}`;
      await addEvent(sql, orderId, "edited_after_approval", "admin", "Lines changed after approval; needs re-approval.");
    }
  });
}

/**
 * Pre-assign an item to dancers ("studio" lines). Skips dancers who already
 * have that item on their order, and orders past approval.
 */
export async function assignItem(input: {
  windowId: string;
  itemId: string;
  dancerIds: string[];
  sizeId: string | null;
  required: boolean;
}): Promise<{ added: number; skipped: number }> {
  return (await db().begin(async (sql) => {
    const [item] = await sql<{ id: string; window_id: string; colors: string[] }[]>`select id, window_id, colors from items where id = ${input.itemId}`;
    if (!item || item.window_id !== input.windowId) throw new OrderError("That item isn't in this order window.");
    let added = 0, skipped = 0;
    const dancers = await sql<{ id: string; family_id: string }[]>`select id, family_id from dancers where id = any(${input.dancerIds}::uuid[])`;
    for (const d of dancers) {
      const order = await getOrCreateOrder(input.windowId, d.family_id, sql);
      const [locked] = await sql<Order[]>`select * from orders where id = ${order.id} for update`;
      if (!["draft", "submitted", "changes_requested", "quoted"].includes(locked.status)) { skipped++; continue; }
      const [dup] = await sql`select 1 from order_lines where order_id = ${order.id} and dancer_id = ${d.id} and item_id = ${input.itemId}`;
      if (dup) { skipped++; continue; }
      await sql`
        insert into order_lines (order_id, dancer_id, item_id, size_id, color, source, required)
        values (${order.id}, ${d.id}, ${input.itemId}, ${input.sizeId}, ${item.colors[0] ?? null}, 'studio', ${input.required})`;
      await addEvent(sql, order.id, "item_assigned", "admin", null);
      added++;
    }
    return { added, skipped };
  })) as { added: number; skipped: number };
}

/** Price every unpriced line from the catalog, add sales tax, total it, and mark the order quoted. */
export async function quoteOrder(orderId: string, familyNote: string | null, taxPercent = config.salesTaxPercent): Promise<Order> {
  const problems = await orderProblems(orderId);
  if (problems.length) throw new OrderError(problems[0]);
  return (await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (!canTransition("quote", order.status)) throw new OrderError("This order can't be sent for approval now.");
    const lines = await sql<OrderLine[]>`${LINE_SELECT(sql)} where l.order_id = ${orderId}`;
    let subtotal = 0;
    for (const l of lines) {
      const unit = l.unit_price_cents ?? l.catalog_unit_cents;
      if (l.unit_price_cents == null) await sql`update order_lines set unit_price_cents = ${unit} where id = ${l.id}`;
      subtotal += unit * l.qty;
    }
    const tax = salesTax(subtotal, taxPercent);
    const [o] = await sql<Order[]>`
      update orders set status = 'quoted', quoted_at = now(), total_cents = ${subtotal + tax}, tax_cents = ${tax}, family_note = ${familyNote?.trim() || null},
        approved_at = null, approver_name = null
      where id = ${orderId} returning *`;
    await addEvent(sql, orderId, "quoted", "admin", familyNote?.trim() || null);
    return o;
  })) as Order;
}

export async function billOrder(orderId: string): Promise<Order> {
  return (await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (!canTransition("bill", order.status)) throw new OrderError("Only approved orders can be billed.");
    const [o] = await sql<Order[]>`update orders set status = 'billed', billed_at = now() where id = ${orderId} returning *`;
    await addEvent(sql, orderId, order.status === "billed" ? "bill_resent" : "billed", "admin");
    return o;
  })) as Order;
}

/**
 * Bills every order still sitting in "approved" (approved before approval billed
 * on its own). Returns the ones billed by this call, so a repeat or a double
 * click never bills an order twice. The caller emails the bills.
 */
export async function billApprovedOrders(windowId: string): Promise<string[]> {
  return (await db().begin(async (sql) => {
    const rows = await sql<{ id: string }[]>`
      update orders set status = 'billed', billed_at = now()
      where window_id = ${windowId} and status = 'approved' returning id`;
    for (const { id } of rows) await addEvent(sql, id, "billed", "admin");
    return rows.map((r) => r.id);
  })) as string[];
}

export type MarkPaidResult = { ok: true } | { ok: false; reason: "not_found" | "already_paid" | "not_billed" };

export async function markOrderPaid(orderId: string, opts: { method: Order["payment_method"]; ref?: string | null; actor?: OrderEvent["actor"] }): Promise<MarkPaidResult> {
  return (await db().begin(async (sql) => {
    const [order] = await sql<Order[]>`select * from orders where id = ${orderId} for update`;
    if (!order) return { ok: false, reason: "not_found" };
    if (order.status === "paid" || order.status === "ordered") return { ok: false, reason: "already_paid" };
    if (!canTransition("markPaid", order.status)) return { ok: false, reason: "not_billed" };
    await sql`
      update orders set status = 'paid', paid_at = now(), payment_method = ${opts.method}, payment_ref = coalesce(${opts.ref ?? null}, payment_ref)
      where id = ${orderId}`;
    await addEvent(sql, orderId, "paid", opts.actor ?? "admin", opts.ref ? `Payment ref ${opts.ref}` : null);
    return { ok: true };
  })) as MarkPaidResult;
}

/** Bookkeeping for a refund (money is returned in PayPal/Venmo). The order goes back to billed. */
export async function markRefunded(orderId: string, note: string, actor: OrderEvent["actor"] = "admin") {
  await db().begin(async (sql) => {
    await sql`update orders set status = 'billed', paid_at = null where id = ${orderId} and status in ('paid', 'ordered')`;
    await addEvent(sql, orderId, "refunded", actor, note);
  });
}

export async function cancelOrder(orderId: string, note: string | null) {
  await db().begin(async (sql) => {
    const order = await lockOrder(sql, orderId);
    if (!canTransition("cancel", order.status)) throw new OrderError("Paid orders can't be cancelled here; refund first.");
    await sql`update orders set status = 'cancelled' where id = ${orderId}`;
    await addEvent(sql, orderId, "cancelled", "admin", note);
  });
}

export async function reopenOrder(orderId: string) {
  await db().begin(async (sql) => {
    await sql`update orders set status = 'submitted' where id = ${orderId} and status = 'cancelled'`;
    await addEvent(sql, orderId, "reopened", "admin");
  });
}

/** Hold an order back from "Send all for approval", or release it. */
export async function setOnHold(orderId: string, hold: boolean) {
  await db().begin(async (sql) => {
    const [o] = await sql<{ on_hold: boolean }[]>`select on_hold from orders where id = ${orderId} for update`;
    if (!o) throw new OrderError("Order not found.");
    if (o.on_hold === hold) return;
    await sql`update orders set on_hold = ${hold} where id = ${orderId}`;
    await addEvent(sql, orderId, hold ? "held" : "released", "admin");
  });
}

/** Statuses "Send all for approval" picks up: waiting on the studio, and (if asked) change requests. */
export function bulkApprovalStatuses(includeChanges: boolean): OrderStatus[] {
  return includeChanges ? ["submitted", "changes_requested"] : ["submitted"];
}

/** Why an order in a list can't be sent for approval yet (the same checks as orderProblems), or null. */
export function listRowProblem(o: Pick<OrderListRow, "line_count" | "unsized" | "uncolored">): string | null {
  if (o.line_count === 0) return "No items";
  if (o.unsized) return `${o.unsized} item${o.unsized === 1 ? "" : "s"} without a size`;
  if (o.uncolored) return `${o.uncolored} item${o.uncolored === 1 ? "" : "s"} without a color`;
  return null;
}

export async function setAdminNote(orderId: string, note: string | null) {
  await db()`update orders set admin_note = ${note?.trim() || null} where id = ${orderId}`;
}

// --- admin lists & summaries -------------------------------------------------------

export type OrderListRow = Order & { family_name: string | null; dancer_names: string[]; emails: string[]; line_count: number; unsized: number; uncolored: number };

export async function listOrders(windowId: string, status?: OrderStatus | OrderStatus[] | "all" | "open" | "held"): Promise<OrderListRow[]> {
  const sql = db();
  return sql<OrderListRow[]>`
    select o.*, f.name as family_name,
      coalesce((select array_agg(d.first_name || coalesce(' ' || nullif(d.last_name, ''), '') order by d.first_name)
        from dancers d where d.family_id = o.family_id), '{}') as dancer_names,
      coalesce((select array_agg(c.email order by c.email) from family_contacts c where c.family_id = o.family_id), '{}') as emails,
      (select count(*)::int from order_lines l where l.order_id = o.id) as line_count,
      (select count(*)::int from order_lines l where l.order_id = o.id and l.size_id is null) as unsized,
      (select count(*)::int from order_lines l join items i on i.id = l.item_id
        where l.order_id = o.id and cardinality(i.colors) > 0 and l.color is null) as uncolored
    from orders o join families f on f.id = o.family_id
    where o.window_id = ${windowId}
      ${Array.isArray(status) ? sql`and o.status = any(${status}::text[])`
        : status === "held" ? sql`and o.on_hold`
        : status && status !== "all" ? (status === "open" ? sql`and o.status not in ('cancelled', 'ordered')` : sql`and o.status = ${status}`) : sql``}
    order by o.submitted_at desc nulls last, o.created_at desc`;
}

export async function countByStatus(windowId: string): Promise<Record<string, number>> {
  const rows = await db()<{ status: string; n: number }[]>`
    select status, count(*)::int as n from orders where window_id = ${windowId} group by status
    union all
    select 'held', count(*)::int from orders where window_id = ${windowId} and on_hold`;
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

export const SUMMARY_FILTER_LABELS: Record<string, string> = { committed: "Approved and later", paid: "Paid", all: "All submitted" };

export const SUMMARY_STATUSES: Record<string, OrderStatus[]> = {
  committed: ["approved", "billed", "paid", "ordered"],
  paid: ["paid", "ordered"],
  all: ["submitted", "quoted", "changes_requested", "approved", "billed", "paid", "ordered"],
};

/** Export filter value for items that have no supplier set. */
export const NO_SUPPLIER = "none";

export async function summaryLines(windowId: string, statuses: OrderStatus[]): Promise<(SummaryLine & { supplier: string | null; item_sort: number })[]> {
  return db()<(SummaryLine & { supplier: string | null; item_sort: number })[]>`
    select i.name as item, i.sort as item_sort, s.name as supplier, z.label as size, z.size_group, z.sort as size_sort, sum(l.qty)::int as qty
    from order_lines l
    join orders o on o.id = l.order_id
    join items i on i.id = l.item_id
    left join suppliers s on s.id = i.supplier_id
    left join item_sizes z on z.id = l.size_id
    where o.window_id = ${windowId} and o.status = any(${statuses}::text[])
    group by i.name, i.sort, s.name, z.label, z.size_group, z.sort
    order by i.sort, i.name`;
}

/** Paid lines for a supplier that haven't been sent to them yet. */
export async function pendingSupplierLines(windowId: string, supplierId: string): Promise<(OrderLine & { order_code: string })[]> {
  const sql = db();
  return sql<(OrderLine & { order_code: string })[]>`
    select x.*, o.code as order_code from (${LINE_SELECT(sql)}) x
    join orders o on o.id = x.order_id
    where o.window_id = ${windowId} and o.status = 'paid' and x.supplier_id = ${supplierId} and x.supplier_submission_id is null
    order by x.item_name, x.size_group desc, x.size_sort, x.dancer_first`;
}

/**
 * Record that these lines were sent to a supplier. Orders whose every line has
 * been sent become "ordered". Lines already sent are ignored, so a double
 * click can't send anything twice.
 */
export async function recordSubmission(input: { windowId: string; supplierId: string; lineIds: string[]; method: "email" | "manual"; recipient: string | null }): Promise<{ submissionId: string; lines: number }> {
  return (await db().begin(async (sql) => {
    const [sub] = await sql<{ id: string }[]>`
      insert into supplier_submissions (window_id, supplier_id, method, recipient, line_count)
      values (${input.windowId}, ${input.supplierId}, ${input.method}, ${input.recipient}, 0) returning id`;
    const marked = await sql<{ order_id: string }[]>`
      update order_lines l set supplier_submission_id = ${sub.id}
      from items i, orders o
      where l.id = any(${input.lineIds}::uuid[]) and l.supplier_submission_id is null
        and i.id = l.item_id and i.supplier_id = ${input.supplierId}
        and o.id = l.order_id and o.status = 'paid' and o.window_id = ${input.windowId}
      returning l.order_id`;
    await sql`update supplier_submissions set line_count = ${marked.length} where id = ${sub.id}`;
    const orderIds = [...new Set(marked.map((m) => m.order_id))];
    for (const id of orderIds) {
      const [{ remaining }] = await sql<{ remaining: number }[]>`
        select count(*)::int as remaining from order_lines l
        where l.order_id = ${id} and l.supplier_submission_id is null`;
      if (remaining === 0) {
        await sql`update orders set status = 'ordered' where id = ${id} and status = 'paid'`;
        await addEvent(sql, id, "ordered", "system", "All items sent to suppliers.");
      }
    }
    return { submissionId: sub.id, lines: marked.length };
  })) as { submissionId: string; lines: number };
}

export async function listSubmissions(windowId: string) {
  return db()<{ id: string; supplier_name: string; method: string; recipient: string | null; line_count: number; submitted_at: Date }[]>`
    select s.id, p.name as supplier_name, s.method, s.recipient, s.line_count, s.submitted_at
    from supplier_submissions s join suppliers p on p.id = s.supplier_id
    where s.window_id = ${windowId} order by s.submitted_at desc`;
}
