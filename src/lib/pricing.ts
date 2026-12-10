// Pure pricing and order-status rules, shared by server and client.

export type OrderStatus =
  | "draft" | "submitted" | "quoted" | "changes_requested" | "approved" | "billed" | "paid" | "ordered" | "cancelled";

export type PriceableItem = {
  price_cents: number;
  printed_name: boolean;
  printed_name_fee_cents: number;
  embroidery: boolean;
  embroidery_fee_cents: number;
};
export type PriceableSize = { price_cents: number | null } | null;
export type PriceableLine = { qty: number; printed_name: string | null; embroidery: boolean };

/** Base (size override or item price) + printed-name fee + embroidery fee, per unit. */
export function catalogUnitPrice(item: PriceableItem, size: PriceableSize, line: Omit<PriceableLine, "qty">): number {
  const base = size?.price_cents ?? item.price_cents;
  const printed = item.printed_name && line.printed_name?.trim() ? item.printed_name_fee_cents : 0;
  const embroidered = item.embroidery && line.embroidery ? item.embroidery_fee_cents : 0;
  return base + printed + embroidered;
}

/** Sales tax on a subtotal, to the nearest cent. */
export function salesTax(subtotalCents: number, percent: number): number {
  return Math.round((subtotalCents * percent) / 100);
}

export function formatUsd(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });
}

/** Families may change their order only before it's priced, or when they've asked for changes. */
export function familyCanEdit(status: OrderStatus): boolean {
  return status === "draft" || status === "changes_requested";
}

export function adminCanEditLines(status: OrderStatus): boolean {
  return ["draft", "submitted", "quoted", "changes_requested", "approved"].includes(status);
}

/** Which statuses each action is allowed from. */
export const TRANSITIONS = {
  submit: ["draft", "changes_requested"],
  quote: ["submitted", "changes_requested", "quoted", "draft"],
  approve: ["quoted"],
  requestChanges: ["quoted"],
  bill: ["approved", "billed"],
  markPaid: ["billed", "approved"],
  markOrdered: ["paid"],
  cancel: ["draft", "submitted", "quoted", "changes_requested", "approved", "billed"],
} as const satisfies Record<string, readonly OrderStatus[]>;

export function canTransition(action: keyof typeof TRANSITIONS, status: OrderStatus): boolean {
  return (TRANSITIONS[action] as readonly OrderStatus[]).includes(status);
}

export const STATUS_LABELS: Record<OrderStatus, string> = {
  draft: "Not submitted",
  submitted: "Waiting for studio review",
  quoted: "Ready for your approval",
  changes_requested: "Changes requested",
  approved: "Approved, waiting for bill",
  billed: "Ready to pay",
  paid: "Paid",
  ordered: "Ordered",
  cancelled: "Cancelled",
};

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function randomOrderCode(len = 5): string {
  let s = "";
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

export type SummaryLine = { item: string; size: string | null; size_group: string | null; size_sort: number | null; qty: number };

/** Item → size → qty totals (the "order summary" deliverable). Unsized lines count under "Size TBD". */
export function summarizeBySize(lines: SummaryLine[]) {
  const byItem = new Map<string, Map<string, { label: string; group: string | null; sort: number; qty: number }>>();
  for (const l of lines) {
    const sizes = byItem.get(l.item) ?? new Map();
    const key = l.size ? `${l.size_group}:${l.size}` : "tbd";
    const cur = sizes.get(key) ?? { label: l.size ?? "Size TBD", group: l.size ? l.size_group : null, sort: l.size_sort ?? 9999, qty: 0 };
    cur.qty += l.qty;
    sizes.set(key, cur);
    byItem.set(l.item, sizes);
  }
  return [...byItem.entries()].map(([item, sizes]) => {
    const rows = [...sizes.values()].sort((a, b) => (a.group ?? "z").localeCompare(b.group ?? "z") || a.sort - b.sort);
    return { item, sizes: rows, total: rows.reduce((s, r) => s + r.qty, 0) };
  });
}
