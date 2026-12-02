import "server-only";
import type postgres from "postgres";
import { db } from "./db";

export type Tx = postgres.TransactionSql | postgres.Sql;

export type WindowStatus = "draft" | "open" | "closed";
export type OrderWindow = {
  id: string;
  slug: string;
  title: string;
  status: WindowStatus;
  closes_at: string | null;
  notes: string | null;
};

export type Supplier = {
  id: string;
  name: string;
  email: string | null;
  submit_method: "email" | "manual";
  notes: string | null;
};

export type ItemSize = {
  id: string;
  item_id: string;
  label: string;
  size_group: "youth" | "adult";
  sort: number;
  price_cents: number | null;
  cost_cents: number | null;
};

export type Item = {
  id: string;
  window_id: string;
  name: string;
  style_code: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  supplier_url: string | null;
  image_url: string | null;
  colors: string[];
  price_cents: number;
  cost_cents: number;
  printed_name: boolean;
  printed_name_fee_cents: number;
  embroidery: boolean;
  embroidery_fee_cents: number;
  sort: number;
  active: boolean;
  sizes: ItemSize[];
};

// --- windows -------------------------------------------------------------------

export async function listWindows(): Promise<OrderWindow[]> {
  return db()<OrderWindow[]>`select * from order_windows order by created_at desc`;
}

export async function getWindow(id: string): Promise<OrderWindow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [w] = await db()<OrderWindow[]>`select * from order_windows where id = ${id}`;
  return w ?? null;
}

/** The window families order in: the newest open one. */
export async function getOpenWindow(): Promise<OrderWindow | null> {
  const [w] = await db()<OrderWindow[]>`select * from order_windows where status = 'open' order by created_at desc limit 1`;
  return w ?? null;
}

/** For admin pages: chosen window, else the open one, else the newest. */
export async function resolveWindow(id?: string | string[]): Promise<OrderWindow | null> {
  if (typeof id === "string") {
    const w = await getWindow(id);
    if (w) return w;
  }
  return (await getOpenWindow()) ?? (await listWindows())[0] ?? null;
}

export async function createWindow(input: { slug: string; title: string; status: WindowStatus; closes_at: string | null; notes: string | null }) {
  const [w] = await db()<OrderWindow[]>`
    insert into order_windows (slug, title, status, closes_at, notes)
    values (${input.slug}, ${input.title}, ${input.status}, ${input.closes_at}, ${input.notes})
    returning *`;
  return w;
}

export async function updateWindow(id: string, input: { title: string; status: WindowStatus; closes_at: string | null; notes: string | null }) {
  await db()`
    update order_windows set title = ${input.title}, status = ${input.status}, closes_at = ${input.closes_at}, notes = ${input.notes}
    where id = ${id}`;
}

/** Copy every item (with sizes and prices) from one window into another. */
export async function copyItems(fromWindowId: string, toWindowId: string): Promise<number> {
  return (await db().begin(async (sql) => {
    const items = await sql<{ id: string }[]>`select id from items where window_id = ${fromWindowId} order by sort`;
    for (const it of items) {
      const [n] = await sql<{ id: string }[]>`
        insert into items (window_id, name, style_code, supplier_id, supplier_url, image_url, colors, price_cents, cost_cents,
          printed_name, printed_name_fee_cents, embroidery, embroidery_fee_cents, sort, active)
        select ${toWindowId}, name, style_code, supplier_id, supplier_url, image_url, colors, price_cents, cost_cents,
          printed_name, printed_name_fee_cents, embroidery, embroidery_fee_cents, sort, active
        from items where id = ${it.id}
        returning id`;
      await sql`
        insert into item_sizes (item_id, label, size_group, sort, price_cents, cost_cents)
        select ${n.id}, label, size_group, sort, price_cents, cost_cents from item_sizes where item_id = ${it.id}`;
    }
    return items.length;
  })) as number;
}

// --- suppliers -----------------------------------------------------------------

export async function listSuppliers(): Promise<Supplier[]> {
  return db()<Supplier[]>`select * from suppliers order by name`;
}

export async function getSupplier(id: string): Promise<Supplier | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [s] = await db()<Supplier[]>`select * from suppliers where id = ${id}`;
  return s ?? null;
}

export async function upsertSupplier(input: { id?: string; name: string; email: string | null; submit_method: "email" | "manual"; notes: string | null }) {
  if (input.id) {
    await db()`
      update suppliers set name = ${input.name}, email = ${input.email}, submit_method = ${input.submit_method}, notes = ${input.notes}
      where id = ${input.id}`;
  } else {
    await db()`insert into suppliers (name, email, submit_method, notes) values (${input.name}, ${input.email}, ${input.submit_method}, ${input.notes})`;
  }
}

// --- items -----------------------------------------------------------------------

export async function listItems(windowId: string, opts: { activeOnly?: boolean } = {}): Promise<Item[]> {
  const sql = db();
  const items = await sql<Omit<Item, "sizes">[]>`
    select i.*, s.name as supplier_name from items i left join suppliers s on s.id = i.supplier_id
    where i.window_id = ${windowId} ${opts.activeOnly ? sql`and i.active` : sql``}
    order by i.sort, i.name`;
  if (items.length === 0) return [];
  const sizes = await sql<ItemSize[]>`
    select * from item_sizes where item_id = any(${items.map((i) => i.id)}::uuid[])
    order by size_group desc, sort`; // 'youth' before 'adult'
  return items.map((i) => ({ ...i, sizes: sizes.filter((s) => s.item_id === i.id) }));
}

export async function getItem(id: string): Promise<Item | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const sql = db();
  const [i] = await sql<Omit<Item, "sizes">[]>`
    select i.*, s.name as supplier_name from items i left join suppliers s on s.id = i.supplier_id where i.id = ${id}`;
  if (!i) return null;
  const sizes = await sql<ItemSize[]>`select * from item_sizes where item_id = ${id} order by size_group desc, sort`;
  return { ...i, sizes };
}

export type ItemInput = {
  name: string;
  style_code: string | null;
  supplier_id: string | null;
  supplier_url: string | null;
  image_url: string | null;
  colors: string[];
  price_cents: number;
  cost_cents: number;
  printed_name: boolean;
  printed_name_fee_cents: number;
  embroidery: boolean;
  embroidery_fee_cents: number;
  sort: number;
  active: boolean;
};

export async function createItem(windowId: string, input: ItemInput, sizes: { youth: string[]; adult: string[] }, tx?: Tx): Promise<string> {
  const run = async (sql: Tx) => {
    const [it] = await sql<{ id: string }[]>`
      insert into items (window_id, name, style_code, supplier_id, supplier_url, image_url, colors, price_cents, cost_cents,
        printed_name, printed_name_fee_cents, embroidery, embroidery_fee_cents, sort, active)
      values (${windowId}, ${input.name}, ${input.style_code}, ${input.supplier_id}, ${input.supplier_url}, ${input.image_url},
        ${input.colors}, ${input.price_cents}, ${input.cost_cents}, ${input.printed_name}, ${input.printed_name_fee_cents},
        ${input.embroidery}, ${input.embroidery_fee_cents}, ${input.sort}, ${input.active})
      returning id`;
    await setSizeRun(sql, it.id, sizes);
    return it.id;
  };
  return tx ? run(tx) : ((await db().begin(run)) as string);
}

export async function updateItem(id: string, input: ItemInput) {
  await db()`
    update items set name = ${input.name}, style_code = ${input.style_code}, supplier_id = ${input.supplier_id},
      supplier_url = ${input.supplier_url}, image_url = ${input.image_url}, colors = ${input.colors},
      price_cents = ${input.price_cents}, cost_cents = ${input.cost_cents},
      printed_name = ${input.printed_name}, printed_name_fee_cents = ${input.printed_name_fee_cents},
      embroidery = ${input.embroidery}, embroidery_fee_cents = ${input.embroidery_fee_cents},
      sort = ${input.sort}, active = ${input.active}
    where id = ${id}`;
}

/**
 * Make an item's sizes match the given labels, keeping existing sizes (and
 * their price overrides) by label. Sizes already on an order can't be removed.
 */
export async function setSizeRun(sql: Tx, itemId: string, sizes: { youth: string[]; adult: string[] }) {
  const wanted = [
    ...sizes.youth.map((label, i) => ({ label, size_group: "youth" as const, sort: i })),
    ...sizes.adult.map((label, i) => ({ label, size_group: "adult" as const, sort: i })),
  ];
  for (const s of wanted) {
    await sql`
      insert into item_sizes (item_id, label, size_group, sort) values (${itemId}, ${s.label}, ${s.size_group}, ${s.sort})
      on conflict (item_id, size_group, label) do update set sort = excluded.sort`;
  }
  const keep = wanted.map((s) => `${s.size_group}:${s.label}`);
  await sql`
    delete from item_sizes z where z.item_id = ${itemId}
      and not ((z.size_group || ':' || z.label) = any(${keep}::text[]))
      and not exists (select 1 from order_lines l where l.size_id = z.id)`;
}

export async function setSizePrices(updates: { id: string; price_cents: number | null; cost_cents: number | null }[]) {
  await db().begin(async (sql) => {
    for (const u of updates) {
      await sql`update item_sizes set price_cents = ${u.price_cents}, cost_cents = ${u.cost_cents} where id = ${u.id}`;
    }
  });
}

/** Parse "XS, S, M" into labels. Commas, semicolons or new lines separate sizes, so "One size" stays one label. */
export function parseSizeList(text: string): string[] {
  return [...new Set(text.split(/[,;\n]+/).map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean))];
}
