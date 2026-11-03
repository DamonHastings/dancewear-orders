// Pure display helpers for order lines (used by pages and emails).
import { formatUsd } from "./pricing";

export type DisplayLine = {
  dancer_id: string;
  dancer_first: string;
  dancer_last: string;
  item_name: string;
  size_label: string | null;
  size_group: "youth" | "adult" | null;
  color: string | null;
  qty: number;
  printed_name: string | null;
  embroidery: boolean;
  embroidery_text: string | null;
  unit_price_cents: number | null;
};

export function sizeText(group: string | null, label: string | null): string {
  if (!label) return "Size not chosen";
  return `${group === "adult" ? "Adult" : "Youth"} ${label}`;
}

/** "Youth M · Pink · Printed: MAYA · Embroidered: Maya" */
export function lineDetails(l: DisplayLine): string {
  return [
    sizeText(l.size_group, l.size_label),
    l.color,
    l.printed_name ? `Printed: ${l.printed_name}` : null,
    l.embroidery ? `Embroidered${l.embroidery_text ? `: ${l.embroidery_text}` : ""}` : null,
  ].filter(Boolean).join(" · ");
}

export function lineTotal(l: Pick<DisplayLine, "qty" | "unit_price_cents">): number | null {
  return l.unit_price_cents == null ? null : l.unit_price_cents * l.qty;
}

export function groupByDancer<T extends DisplayLine>(lines: T[]): { dancerId: string; name: string; lines: T[]; subtotal: number }[] {
  const groups = new Map<string, { dancerId: string; name: string; lines: T[]; subtotal: number }>();
  for (const l of lines) {
    const g = groups.get(l.dancer_id) ?? { dancerId: l.dancer_id, name: [l.dancer_first, l.dancer_last].filter(Boolean).join(" "), lines: [], subtotal: 0 };
    g.lines.push(l);
    g.subtotal += lineTotal(l) ?? 0;
    groups.set(l.dancer_id, g);
  }
  return [...groups.values()];
}

export function money(cents: number | null): string {
  return cents == null ? "—" : formatUsd(cents);
}

export function csvCell(v: unknown): string {
  let s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
