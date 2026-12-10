// Turning Claude's reading of a paper form into suggested dancers and order
// lines. Pure functions only (no database, no API), so they're unit-tested.

/** One dancer's form as read from the PDF. Item names come from the catalog list we sent. */
export type ExtractedLine = {
  item: string; // a catalog item name, or "Other"
  item_as_written: string;
  size_group: "youth" | "adult" | "unknown";
  size: string | null;
  color: string | null;
  qty: number;
  printed_name: string | null;
  embroidery_text: string | null;
  unclear: boolean;
  note: string | null;
};

export type ExtractedForm = {
  pages: number[];
  dancer_first_name: string;
  dancer_last_name: string;
  parent_name: string | null;
  parent_email: string | null;
  team: string | null;
  lines: ExtractedLine[];
  notes: string | null;
};

export const OTHER_ITEM = "Other";

export type CatalogItem = {
  id: string;
  name: string;
  style_code: string | null;
  colors: string[];
  printed_name: boolean;
  embroidery: boolean;
  sizes: { id: string; label: string; size_group: "youth" | "adult" }[];
};

export type RosterDancer = { id: string; family_id: string; first_name: string; last_name: string; nickname?: string | null; team: string | null; family_label: string; emails: string[] };

/** The window's existing orders, so the review can say where each form lands. */
export type OrderContext = {
  /** By family id. */
  orders: Record<string, { code: string; status: string; label: string }>;
  /** Item/size pairs already on each dancer's order, by dancer id. */
  lines: Record<string, { item_id: string; size_id: string | null }[]>;
};

/** Statuses an import may add lines to (same rule as applyImport). */
export const IMPORTABLE_STATUSES = ["draft", "submitted", "changes_requested"];

export type DancerChoice =
  | { mode: "existing"; dancer_id: string }
  | {
      mode: "new";
      first_name: string;
      last_name: string;
      /** Optional: paper forms often have no email. It can be added on the roster later. */
      parent_email: string;
      parent_name: string;
      team: string;
      /** "new" (a new family), an existing family id, or "form:N" to share the new family of form N in this import (siblings). */
      family: string;
    };

export type RosterFamily = { id: string; label: string; emails: string[] };

/** One entry per family, from the dancer list. */
export function familiesOf(roster: RosterDancer[]): RosterFamily[] {
  const byId = new Map<string, RosterFamily>();
  for (const d of roster) if (!byId.has(d.family_id)) byId.set(d.family_id, { id: d.family_id, label: d.family_label, emails: d.emails });
  return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export type ReviewLine = {
  include: boolean;
  item_id: string;
  size_id: string;
  color: string;
  qty: number;
  printed_name: string;
  embroidery: boolean;
  embroidery_text: string;
  /** What the form said, for the admin to compare. */
  read_as: string;
  warnings: string[];
};

export type ReviewForm = {
  /** Position of this form in the upload; stays the same as other forms are imported or removed. */
  index: number;
  include: boolean;
  pages: number[];
  read_name: string;
  match: "exact" | "likely" | "none";
  dancer: DancerChoice;
  /** Kept so switching to "new dancer" can prefill from the form. */
  read: { first_name: string; last_name: string; parent_email: string; parent_name: string; team: string };
  lines: ReviewLine[];
  notes: string | null;
  /** Form-level problems, e.g. the same dancer on two forms. */
  warnings: string[];
};

// --- normalizing ------------------------------------------------------------------

export function normalizeName(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, " ")
    .replace(/[\s'-]+/g, " ")
    .trim();
}

const normSize = (s: string) => s.toUpperCase().replace(/[\s.]/g, "");

/** Levenshtein distance, small strings only. */
export function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

// --- matching ---------------------------------------------------------------------

export function matchItem(items: CatalogItem[], line: Pick<ExtractedLine, "item" | "item_as_written">): CatalogItem | null {
  const byName = (n: string) => items.find((i) => normalizeName(i.name) === normalizeName(n));
  if (line.item !== OTHER_ITEM) {
    const hit = byName(line.item);
    if (hit) return hit;
  }
  const written = line.item_as_written ?? "";
  return (
    byName(written) ??
    items.find((i) => i.style_code && normSize(written).includes(normSize(i.style_code))) ??
    null
  );
}

/**
 * Find the size on the item. "youth"/"adult" decides between labels that
 * exist in both runs (like S). The form writes child and adult codes as
 * SC / SA, so "S" in the youth row also matches "SC".
 */
export function matchSize(item: CatalogItem, size: string | null, group: ExtractedLine["size_group"]) {
  if (!size?.trim()) return null;
  const want = normSize(size);
  const inGroup = (g: string) => item.sizes.filter((s) => group === "unknown" || s.size_group === g);
  const exact = item.sizes.filter((s) => normSize(s.label) === want);
  const preferred = exact.filter((s) => group === "unknown" || s.size_group === group);
  if (preferred.length === 1) return preferred[0];
  if (exact.length === 1) return exact[0];
  if (group !== "unknown") {
    const suffix = group === "youth" ? "C" : "A";
    const coded = inGroup(group).filter((s) => normSize(s.label) === want + suffix || normSize(s.label) + suffix === want);
    if (coded.length === 1) return coded[0];
  }
  return null;
}

export function matchDancer(roster: RosterDancer[], form: Pick<ExtractedForm, "dancer_first_name" | "dancer_last_name" | "parent_email">): { dancer: RosterDancer | null; match: ReviewForm["match"] } {
  const first = normalizeName(form.dancer_first_name);
  const last = normalizeName(form.dancer_last_name);
  const email = (form.parent_email ?? "").trim().toLowerCase();
  if (!first) return { dancer: null, match: "none" };

  const unique = (list: RosterDancer[]) => (list.length === 1 ? list[0] : null);
  // A paper form may give the name the dancer goes by ("Ceci" for Cecilia).
  const firstIs = (d: RosterDancer) => normalizeName(d.first_name) === first || (!!d.nickname && normalizeName(d.nickname) === first);
  const exact = unique(roster.filter((d) => firstIs(d) && normalizeName(d.last_name) === last));
  if (exact) return { dancer: exact, match: "exact" };
  if (email) {
    const sameFamily = unique(roster.filter((d) => d.emails.includes(email) && firstIs(d)));
    if (sameFamily) return { dancer: sameFamily, match: "exact" };
  }
  const close = unique(
    roster.filter((d) => {
      const f = normalizeName(d.first_name), l = normalizeName(d.last_name);
      return (firstIs(d) && last && editDistance(l, last) <= 2) || (l === last && last && editDistance(f, first) <= 1);
    }),
  );
  if (close) return { dancer: close, match: "likely" };
  return { dancer: null, match: "none" };
}

// --- building the review ------------------------------------------------------------

function describeLine(l: ExtractedLine): string {
  const size = l.size ? `${l.size_group === "unknown" ? "" : `${l.size_group} `}${l.size}` : "no size";
  return [l.item_as_written || l.item, size, l.qty > 1 ? `× ${l.qty}` : "", l.color, l.printed_name && `name: ${l.printed_name}`, l.embroidery_text && `embroider: ${l.embroidery_text}`]
    .filter(Boolean)
    .join(" · ");
}

export function reviewLine(items: CatalogItem[], l: ExtractedLine): ReviewLine {
  const warnings: string[] = [];
  const item = matchItem(items, l);
  if (!item) warnings.push(`Not in the catalog: "${l.item_as_written || l.item}"`);
  const size = item ? matchSize(item, l.size, l.size_group) : null;
  if (item && !size) warnings.push(l.size ? `Size "${l.size}" isn't one of this item's sizes` : "No size marked");
  let color = "";
  if (item && item.colors.length) {
    color = item.colors.find((c) => c.toLowerCase() === (l.color ?? "").trim().toLowerCase()) ?? "";
    if (!color) {
      // Default to the first color; only worth a warning when there was a choice to make.
      color = item.colors[0];
      if (l.color) warnings.push(`Color "${l.color}" isn't offered, so it's ${color}`);
      else if (item.colors.length > 1) warnings.push(`No color marked, so it's ${color}`);
    }
  }
  if (l.unclear) warnings.push(l.note ? `Hard to read: ${l.note}` : "Hard to read on the form");
  else if (l.note) warnings.push(l.note);
  const qty = Math.min(20, Math.max(1, Math.round(l.qty) || 1));
  if (qty !== l.qty) warnings.push(`Quantity read as ${l.qty}`);
  const printed = item?.printed_name && l.printed_name?.trim() ? l.printed_name.trim().slice(0, 30) : "";
  const embroidery = Boolean(item?.embroidery && l.embroidery_text?.trim());
  if (l.printed_name?.trim() && item && !item.printed_name) warnings.push("Has a printed name, but this item doesn't offer one");
  if (l.embroidery_text?.trim() && item && !item.embroidery) warnings.push("Has embroidery, but this item doesn't offer it");
  return {
    include: Boolean(item),
    item_id: item?.id ?? "",
    size_id: size?.id ?? "",
    color,
    qty,
    printed_name: printed,
    embroidery,
    embroidery_text: embroidery ? l.embroidery_text!.trim().slice(0, 40) : "",
    read_as: describeLine(l),
    warnings,
  };
}

/** Where a form's lines will go, in words, and whether that order can take them. */
export function destinationFor(
  choice: DancerChoice,
  roster: RosterDancer[],
  ctx: OrderContext,
  peers: Pick<ReviewForm, "index" | "read_name" | "pages">[] = [],
): { text: string; ok: boolean } {
  let familyId: string | undefined;
  if (choice.mode === "existing") {
    familyId = roster.find((r) => r.id === choice.dancer_id)?.family_id;
  } else if (choice.family.startsWith("form:")) {
    const peer = peers.find((p) => p.index === Number(choice.family.slice(5)));
    const where = peer?.pages.length ? ` (page ${peer.pages.join(", ")})` : "";
    return { text: `Joins ${peer?.read_name ?? "another form"}'s new family${where}, on one shared order`, ok: Boolean(peer) };
  } else if (choice.family !== "new") {
    familyId = choice.family;
  } else {
    const email = choice.parent_email.trim().toLowerCase();
    return {
      text: email ? `New family for ${email}, with a new order` : "New family with a new order. No parent email yet: add one on the roster so they can sign in",
      ok: true,
    };
  }
  const familyName = roster.find((r) => r.family_id === familyId)?.family_label ?? "family";
  const order = familyId ? ctx.orders[familyId] : undefined;
  if (!order) return { text: `Starts an order for the ${familyName}`, ok: true };
  if (!IMPORTABLE_STATUSES.includes(order.status)) {
    return { text: `${familyName} order #${order.code} is already ${order.label}, so this form will be skipped`, ok: false };
  }
  return { text: `Adds to the ${familyName} order #${order.code} (${order.label})`, ok: true };
}

const sameLine = (a: { item_id: string; size_id: string | null }, b: { item_id: string; size_id: string | null }) =>
  a.item_id === b.item_id && (a.size_id || null) === (b.size_id || null);

export function buildReview(forms: ExtractedForm[], items: CatalogItem[], roster: RosterDancer[], ctx: OrderContext = { orders: {}, lines: {} }): ReviewForm[] {
  const reviews = forms.map((f, index) => {
    const { dancer, match } = matchDancer(roster, f);
    const read = {
      first_name: f.dancer_first_name.trim(),
      last_name: f.dancer_last_name.trim(),
      parent_email: (f.parent_email ?? "").trim().toLowerCase(),
      parent_name: (f.parent_name ?? "").trim(),
      team: (f.team ?? "").trim(),
    };
    const lines = f.lines.map((l) => reviewLine(items, l));
    // A new dancer whose parent email is already on the roster joins that family.
    const emailFamily = read.parent_email ? roster.find((r) => r.emails.includes(read.parent_email))?.family_id : undefined;
    const choice: DancerChoice = dancer ? { mode: "existing", dancer_id: dancer.id } : { mode: "new", ...read, family: emailFamily ?? "new" };

    // Items already on this dancer's order: probably the same form scanned
    // again, or ordered online too. Leave them unticked.
    const existing = dancer ? ctx.lines[dancer.id] ?? [] : [];
    for (const l of lines) {
      if (l.item_id && existing.some((e) => sameLine(e, l))) {
        l.include = false;
        l.warnings.push(`Already on ${read.first_name || "this dancer"}'s order`);
      }
    }
    return {
      index,
      include: lines.some((l) => l.include) && destinationFor(choice, roster, ctx).ok,
      pages: f.pages,
      read_name: `${read.first_name} ${read.last_name}`.trim() || "(no name)",
      match,
      dancer: choice,
      read,
      lines,
      notes: f.notes,
      warnings: [] as string[],
    } satisfies ReviewForm;
  });

  // New dancers with no email and the same last name as an earlier new
  // dancer in this PDF are probably siblings: suggest one family.
  reviews.forEach((r, i) => {
    if (r.dancer.mode !== "new" || r.dancer.family !== "new") return;
    const last = normalizeName(r.read.last_name);
    if (!last) return;
    const email = r.read.parent_email;
    const j = reviews.findIndex(
      (o, k) => k < i && o.dancer.mode === "new" && o.dancer.family === "new" && normalizeName(o.read.last_name) === last && (!email || !o.read.parent_email || o.read.parent_email === email),
    );
    if (j < 0 || normalizeName(reviews[j].read.first_name) === normalizeName(r.read.first_name)) return;
    r.dancer = { ...r.dancer, family: `form:${j}` };
    r.warnings.push(`Put in one family with ${reviews[j].read_name} (same last name). Change the family if they aren't siblings.`);
  });

  // The same dancer on two forms in one PDF: keep the first ticked.
  const seen = new Map<string, ReviewForm>();
  for (const r of reviews) {
    const key = r.dancer.mode === "existing" ? r.dancer.dancer_id : `new:${normalizeName(r.read_name)}`;
    const first = seen.get(key);
    if (!first) {
      seen.set(key, r);
      continue;
    }
    const pages = (x: ReviewForm) => (x.pages.length ? `page ${x.pages.join(", ")}` : "another form");
    r.warnings.push(`${r.read_name} is also on ${pages(first)}. Check it isn't the same form twice.`);
    first.warnings.push(`${r.read_name} is also on ${pages(r)}.`);
    r.include = false;
  }
  return reviews;
}
