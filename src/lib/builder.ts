// Shared shapes for the order builder (client) and its server action.
export type BuilderItem = {
  id: string;
  name: string;
  style_code: string | null;
  image_url: string | null;
  colors: string[];
  price_cents: number;
  printed_name: boolean;
  printed_name_fee_cents: number;
  embroidery: boolean;
  embroidery_fee_cents: number;
  sizes: { id: string; label: string; size_group: "youth" | "adult"; price_cents: number | null }[];
};

export type BuilderDancer = { id: string; first_name: string; last_name: string; nickname?: string | null };

/** What to call the dancer: their nickname, else their first name. */
export function callName(d: { first_name: string; nickname?: string | null }): string {
  return d.nickname?.trim() || d.first_name;
}

export type BuilderLine = {
  key: string;
  id?: string;
  dancer_id: string;
  item_id: string;
  size_id: string | null;
  color: string | null;
  qty: number;
  printed_name: string | null;
  embroidery: boolean;
  embroidery_text: string | null;
  required: boolean;
  source: "family" | "studio";
  unit_price_cents?: number | null;
};

export function toBuilderLine(l: Omit<BuilderLine, "key" | "id"> & { id: string }): BuilderLine {
  return {
    key: l.id,
    id: l.id,
    dancer_id: l.dancer_id,
    item_id: l.item_id,
    size_id: l.size_id,
    color: l.color,
    qty: l.qty,
    printed_name: l.printed_name,
    embroidery: l.embroidery,
    embroidery_text: l.embroidery_text,
    required: l.required,
    source: l.source,
    unit_price_cents: l.unit_price_cents ?? null,
  };
}

/** Client-side check mirroring orderProblems(). */
export function lineProblem(l: BuilderLine, item: BuilderItem | undefined): string | null {
  if (!item) return "This item is no longer available.";
  if (!l.size_id) return "Pick a size.";
  if (item.colors.length > 0 && !l.color) return "Pick a color.";
  return null;
}
