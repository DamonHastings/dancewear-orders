"use client";

import { useMemo, useState, useTransition } from "react";
import { destinationFor, familiesOf, type CatalogItem, type OrderContext, type ReviewForm, type ReviewLine, type RosterDancer } from "@/lib/form-match";
import { Badge, Button, Card, Notice, cx } from "./ui";

type Decision = { forms: { index: number; include: boolean; pages: number[]; dancer: ReviewForm["dancer"]; lines: Omit<ReviewLine, "read_as" | "warnings">[] }[] };

const cell = "h-9 rounded-md bg-surface px-2 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-brand disabled:opacity-50";
const NEW = "__new__";

/** Check and correct what Claude read from each paper form, then import. */
export function FormImportReview({
  importId,
  initial,
  items,
  roster,
  orders,
  apply,
  dismiss,
}: {
  importId: string;
  initial: ReviewForm[];
  items: CatalogItem[];
  roster: RosterDancer[];
  orders: OrderContext;
  apply: (importId: string, decision: Decision) => Promise<{ error?: string } | undefined>;
  dismiss: (importId: string, index: number) => Promise<void>;
}) {
  const [forms, setForms] = useState(initial);
  // An error from importing one form shows on that form; from "import ticked", at the bottom.
  const [error, setError] = useState<{ index: number | null; text: string } | null>(null);
  const [pending, start] = useTransition();
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const families = useMemo(() => familiesOf(roster), [roster]);
  const sortedRoster = useMemo(() => [...roster].sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`)), [roster]);

  const setForm = (fi: number, patch: Partial<ReviewForm>) => setForms((fs) => fs.map((f, i) => (i === fi ? { ...f, ...patch } : f)));
  const setLine = (fi: number, li: number, patch: Partial<ReviewLine>) =>
    setForms((fs) => fs.map((f, i) => (i === fi ? { ...f, lines: f.lines.map((l, j) => (j === li ? { ...l, ...patch } : l)) } : f)));

  const chosen = forms.filter((f) => f.include);
  const lineCount = chosen.reduce((s, f) => s + f.lines.filter((l) => l.include).length, 0);

  const submit = (only: ReviewForm | null) => {
    setError(null);
    const list = only ? [{ ...only, include: true }] : forms.filter((f) => f.include);
    start(async () => {
      const res = await apply(importId, {
        forms: list.map((f) => ({
          index: f.index,
          include: true,
          pages: f.pages,
          dancer: f.dancer,
          lines: f.lines.map(({ include, item_id, size_id, color, qty, printed_name, embroidery, embroidery_text }) => ({ include, item_id, size_id, color, qty, printed_name, embroidery, embroidery_text })),
        })),
      });
      if (res?.error) setError({ index: only ? only.index : null, text: res.error });
    });
  };
  const remove = (f: ReviewForm) => {
    setError(null);
    start(() => dismiss(importId, f.index));
  };

  return (
    <div className="space-y-4 pb-28">
      {forms.length === 0 && <Notice>Claude didn&apos;t find any filled-in forms in this PDF.</Notice>}
      {forms.map((f, fi) => {
        const pages = f.pages.length ? `Page ${f.pages.join(", ")}` : "";
        let dest = destinationFor(f.dancer, roster, orders, forms);
        const peerIndex = f.dancer.mode === "new" && f.dancer.family.startsWith("form:") ? Number(f.dancer.family.slice(5)) : -1;
        if (peerIndex >= 0) {
          const peer = forms.find((x) => x.index === peerIndex);
          if (!peer?.include || peer.dancer.mode !== "new" || peer.dancer.family !== "new") {
            dest = { ok: false, text: `Pick a family: ${peer?.read_name ?? "the other form"} isn't being imported as a new family` };
          }
        }
        return (
          <Card key={f.index} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-line bg-canvas px-4 py-3">
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" className="size-4 accent-brand" checked={f.include} onChange={(e) => setForm(fi, { include: e.target.checked })} aria-label={`Import ${f.read_name}`} />
                {f.read_name}
              </label>
              <span className="text-sm text-muted">{pages}</span>
              {f.match === "exact" && <Badge tone="ok">On the roster</Badge>}
              {f.match === "likely" && <Badge tone="warn">Likely match: check</Badge>}
              {f.match === "none" && <Badge tone="brand">Not on the roster</Badge>}
              <span className="ml-auto flex items-center gap-1.5">
                <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => remove(f)} aria-label={`Remove ${f.read_name} without importing`}>
                  Remove
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={pending || !dest.ok || !f.lines.some((l) => l.include)}
                  title={!dest.ok ? dest.text : undefined}
                  onClick={() => submit(f)}
                  aria-label={`Import ${f.read_name} now`}
                >
                  Import
                </Button>
              </span>
            </div>
            {error && error.index === f.index && (
              <div className="border-b border-line px-4 py-3"><Notice tone="danger">{error.text}</Notice></div>
            )}

            <div className={cx("space-y-3 p-4", !f.include && "opacity-60")}>
              <div className="flex flex-wrap items-end gap-3">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Dancer</span>
                  <select
                    className={cx(cell, "min-w-72")}
                    disabled={!f.include}
                    value={f.dancer.mode === "existing" ? f.dancer.dancer_id : NEW}
                    onChange={(e) =>
                      setForm(fi, { dancer: e.target.value === NEW ? { mode: "new", ...f.read, family: "new" } : { mode: "existing", dancer_id: e.target.value } })
                    }
                  >
                    <option value={NEW}>New dancer (from the form)</option>
                    {sortedRoster.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.first_name}{d.nickname ? ` (${d.nickname})` : ""} {d.last_name}: {d.family_label}
                      </option>
                    ))}
                  </select>
                </label>
                {f.read.parent_email && <span className="pb-2 text-sm text-muted">Form email: {f.read.parent_email}</span>}
              </div>

              {f.dancer.mode === "new" && (
                <div className="grid gap-2 sm:grid-cols-5">
                  {(
                    [
                      ["first_name", "First name"],
                      ["last_name", "Last name"],
                      ["parent_email", "Parent email (optional)"],
                      ["parent_name", "Parent name"],
                      ["team", "Team"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="block">
                      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
                      <input
                        className={cx(cell, "w-full")}
                        disabled={!f.include}
                        value={f.dancer.mode === "new" ? f.dancer[key] : ""}
                        onChange={(e) => f.dancer.mode === "new" && setForm(fi, { dancer: { ...f.dancer, [key]: e.target.value } })}
                        aria-label={`${label} for ${f.read_name}`}
                      />
                    </label>
                  ))}
                  <label className="block sm:col-span-5">
                    <span className="mb-1 block text-xs font-medium text-muted">Family</span>
                    <select
                      className={cx(cell, "w-full max-w-xl")}
                      disabled={!f.include}
                      value={f.dancer.family}
                      onChange={(e) => f.dancer.mode === "new" && setForm(fi, { dancer: { ...f.dancer, family: e.target.value } })}
                      aria-label={`Family for ${f.read_name}`}
                    >
                      <option value="new">New family</option>
                      {forms.map((o) =>
                        o.index !== f.index && o.dancer.mode === "new" && (o.dancer.family === "new" || (f.dancer.mode === "new" && f.dancer.family === `form:${o.index}`)) && o.index < f.index ? (
                          <option key={`form:${o.index}`} value={`form:${o.index}`}>
                            Same new family as {o.read_name}{o.pages.length ? ` (page ${o.pages.join(", ")})` : ""}
                          </option>
                        ) : null,
                      )}
                      {families.map((fam) => (
                        <option key={fam.id} value={fam.id}>
                          {fam.label} ({fam.emails[0] ?? "no email yet"})
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs text-muted sm:col-span-5">
                    No email on the form? Leave it blank and add it on the family&apos;s roster page later; they can sign in once it&apos;s there.
                  </p>
                </div>
              )}

              <p className={cx("text-sm", dest.ok ? "text-muted" : "font-medium text-danger")}>→ {dest.text}</p>
              {f.warnings.map((w) => <Notice key={w}>{w}</Notice>)}
              {f.notes && <Notice>Note from the form: {f.notes}</Notice>}

              <div className="overflow-x-auto rounded-lg ring-1 ring-line">
                <table className="w-full min-w-[860px] text-left text-sm">
                  <thead className="bg-canvas text-muted">
                    <tr className="[&_th]:px-2 [&_th]:py-2 [&_th]:font-semibold">
                      <th /><th>On the form</th><th>Item</th><th>Size</th><th>Color</th><th>Qty</th><th>Name / embroidery</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.lines.length === 0 && <tr><td colSpan={7} className="px-2 py-3 text-muted">No items marked.</td></tr>}
                    {f.lines.map((l, li) => {
                      const item = itemById.get(l.item_id);
                      const off = !f.include || !l.include;
                      return (
                        <tr key={li} className={cx("border-t border-line align-top [&_td]:px-2 [&_td]:py-2", l.warnings.length > 0 && l.include && "bg-warn-soft/40")}>
                          <td><input type="checkbox" className="mt-2 size-4 accent-brand" disabled={!f.include} checked={l.include} onChange={(e) => setLine(fi, li, { include: e.target.checked })} aria-label={`Include ${l.read_as}`} /></td>
                          <td className="max-w-64">
                            <div>{l.read_as}</div>
                            {l.warnings.map((w) => <div key={w} className="text-xs font-medium text-warn">{w}</div>)}
                          </td>
                          <td>
                            <select className={cx(cell, "max-w-48")} disabled={off} value={l.item_id} onChange={(e) => setLine(fi, li, { item_id: e.target.value, size_id: "", color: items.find((i) => i.id === e.target.value)?.colors[0] ?? "" })} aria-label="Item">
                              <option value="">Item…</option>
                              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                            </select>
                          </td>
                          <td>
                            <select className={cell} disabled={off || !item} value={l.size_id} onChange={(e) => setLine(fi, li, { size_id: e.target.value })} aria-label="Size">
                              <option value="">No size</option>
                              {item?.sizes.map((s) => <option key={s.id} value={s.id}>{s.size_group === "adult" ? "Adult" : "Youth"} {s.label}</option>)}
                            </select>
                          </td>
                          <td>
                            {item && item.colors.length > 0 ? (
                              <select className={cell} disabled={off} value={l.color} onChange={(e) => setLine(fi, li, { color: e.target.value })} aria-label="Color">
                                <option value="">Color…</option>
                                {item.colors.map((c) => <option key={c}>{c}</option>)}
                              </select>
                            ) : <span className="text-muted">—</span>}
                          </td>
                          <td>
                            <input type="number" min={1} max={20} className={cx(cell, "w-16")} disabled={off} value={l.qty} onChange={(e) => setLine(fi, li, { qty: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} aria-label="Qty" />
                          </td>
                          <td className="space-y-1">
                            {item?.printed_name && (
                              <input className={cx(cell, "w-36")} disabled={off} placeholder="Printed name" maxLength={30} value={l.printed_name} onChange={(e) => setLine(fi, li, { printed_name: e.target.value })} aria-label="Printed name" />
                            )}
                            {item?.embroidery && (
                              <div className="flex items-center gap-1">
                                <input type="checkbox" className="accent-brand" disabled={off} checked={l.embroidery} onChange={(e) => setLine(fi, li, { embroidery: e.target.checked })} aria-label="Embroider" />
                                <input className={cx(cell, "w-32")} disabled={off || !l.embroidery} placeholder="Embroidery" maxLength={40} value={l.embroidery_text} onChange={(e) => setLine(fi, li, { embroidery_text: e.target.value })} aria-label="Embroidery text" />
                              </div>
                            )}
                            {!item?.printed_name && !item?.embroidery && <span className="text-muted">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
        );
      })}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          {error && error.index === null && <div className="basis-full"><Notice tone="danger">{error.text}</Notice></div>}
          <span className="mr-auto text-sm text-muted">
            {chosen.length} of {forms.length} forms ticked · {lineCount} item{lineCount === 1 ? "" : "s"}. Lines without a size can be fixed on the order later.
          </span>
          <Button type="button" disabled={pending || chosen.length === 0} onClick={() => submit(null)}>
            {pending ? "Importing…" : `Import ${chosen.length} ticked form${chosen.length === 1 ? "" : "s"} (${lineCount} item${lineCount === 1 ? "" : "s"})`}
          </Button>
        </div>
      </div>
    </div>
  );
}
