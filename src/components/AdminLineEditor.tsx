"use client";

import { useState, useTransition } from "react";
import { callName, lineProblem, type BuilderDancer, type BuilderItem, type BuilderLine } from "@/lib/builder";
import { catalogUnitPrice, formatUsd } from "@/lib/pricing";
import { Button, Notice, cx } from "./ui";

type SaveResult = { error?: string; lines?: BuilderLine[] };

let seq = 0;
const cell = "h-9 rounded-md bg-surface px-2 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-brand";

/** Admin "build cart": edit every line, including price overrides and the required flag. */
export function AdminLineEditor({
  dancers,
  items,
  initialLines,
  editable,
  save,
}: {
  dancers: BuilderDancer[];
  items: BuilderItem[];
  initialLines: BuilderLine[];
  editable: boolean;
  save: (lines: BuilderLine[]) => Promise<SaveResult>;
}) {
  const [lines, setLines] = useState(initialLines);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const itemById = new Map(items.map((i) => [i.id, i]));

  const catalogUnit = (l: BuilderLine) => {
    const item = itemById.get(l.item_id);
    return item ? catalogUnitPrice(item, item.sizes.find((s) => s.id === l.size_id) ?? null, l) : null;
  };
  const update = (key: string, patch: Partial<BuilderLine>) => {
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        // A price that was just the old catalog price follows the new size/options.
        if (!("unit_price_cents" in patch) && l.unit_price_cents != null && l.unit_price_cents === catalogUnit(l)) next.unit_price_cents = null;
        return next;
      }),
    );
    setDirty(true);
    setMsg(null);
  };
  const add = () => {
    setLines((ls) => [
      ...ls,
      { key: `new-${seq++}`, dancer_id: dancers[0]?.id ?? "", item_id: "", size_id: null, color: null, qty: 1, printed_name: null, embroidery: false, embroidery_text: null, required: false, source: "studio", unit_price_cents: null },
    ]);
    setDirty(true);
  };

  const unit = (l: BuilderLine) => {
    const item = itemById.get(l.item_id);
    if (!item) return 0;
    return l.unit_price_cents ?? catalogUnitPrice(item, item.sizes.find((s) => s.id === l.size_id) ?? null, l);
  };
  const total = lines.reduce((s, l) => s + unit(l) * l.qty, 0);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg ring-1 ring-line">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-canvas text-muted">
            <tr className="[&_th]:px-2 [&_th]:py-2 [&_th]:font-semibold">
              <th>Dancer</th><th>Item</th><th>Size</th><th>Color</th><th>Qty</th><th>Name / embroidery</th><th>Unit $</th><th>Line</th><th title="Family can't remove it">Req.</th><th />
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 && (
              <tr><td colSpan={10} className="px-2 py-3 text-muted">No lines yet.</td></tr>
            )}
            {lines.map((l) => {
              const item = itemById.get(l.item_id);
              const problem = l.item_id ? lineProblem(l, item) : "Pick an item.";
              return (
                <tr key={l.key} className={cx("border-t border-line align-top [&_td]:px-2 [&_td]:py-2", problem && "bg-warn-soft/40")}>
                  <td>
                    <select disabled={!editable} className={cell} value={l.dancer_id} onChange={(e) => update(l.key, { dancer_id: e.target.value })}>
                      {dancers.map((d) => <option key={d.id} value={d.id}>{callName(d)}</option>)}
                    </select>
                  </td>
                  <td>
                    <select disabled={!editable} className={cx(cell, "max-w-44")} value={l.item_id} onChange={(e) => update(l.key, { item_id: e.target.value, size_id: null, color: itemById.get(e.target.value)?.colors[0] ?? null })}>
                      <option value="">Item…</option>
                      {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                    </select>
                    {l.source === "family" && <div className="mt-1 text-xs text-muted">picked by family</div>}
                  </td>
                  <td>
                    <select disabled={!editable || !item} className={cell} value={l.size_id ?? ""} onChange={(e) => update(l.key, { size_id: e.target.value || null })}>
                      <option value="">Size…</option>
                      {item?.sizes.map((s) => <option key={s.id} value={s.id}>{s.size_group === "adult" ? "A" : "Y"} {s.label}</option>)}
                    </select>
                  </td>
                  <td>
                    {item && item.colors.length > 0 ? (
                      <select disabled={!editable} className={cell} value={l.color ?? ""} onChange={(e) => update(l.key, { color: e.target.value || null })}>
                        <option value="">Color…</option>
                        {item.colors.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    ) : <span className="text-muted">—</span>}
                  </td>
                  <td>
                    <input disabled={!editable} type="number" min={1} max={20} className={cx(cell, "w-16")} value={l.qty} onChange={(e) => update(l.key, { qty: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} />
                  </td>
                  <td className="space-y-1">
                    {item?.printed_name && (
                      <input disabled={!editable} placeholder="Printed name" className={cx(cell, "w-36")} value={l.printed_name ?? ""} onChange={(e) => update(l.key, { printed_name: e.target.value || null })} />
                    )}
                    {item?.embroidery && (
                      <div className="flex items-center gap-1">
                        <input disabled={!editable} type="checkbox" className="accent-brand" checked={l.embroidery} onChange={(e) => update(l.key, { embroidery: e.target.checked })} aria-label="Embroider" />
                        <input disabled={!editable || !l.embroidery} placeholder="Embroidery" className={cx(cell, "w-32")} value={l.embroidery_text ?? ""} onChange={(e) => update(l.key, { embroidery_text: e.target.value || null })} />
                      </div>
                    )}
                    {!item?.printed_name && !item?.embroidery && <span className="text-muted">—</span>}
                  </td>
                  <td>
                    <input
                      disabled={!editable}
                      inputMode="decimal"
                      placeholder={item ? (catalogUnitPrice(item, item.sizes.find((s) => s.id === l.size_id) ?? null, l) / 100).toFixed(2) : ""}
                      className={cx(cell, "w-20")}
                      value={l.unit_price_cents == null ? "" : (l.unit_price_cents / 100).toString()}
                      onChange={(e) => {
                        const v = e.target.value.replace(/[$,\s]/g, "");
                        update(l.key, { unit_price_cents: v === "" || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100) });
                      }}
                      title="Blank = catalog price"
                    />
                  </td>
                  <td className="tabular-nums">{formatUsd(unit(l) * l.qty)}</td>
                  <td><input disabled={!editable} type="checkbox" className="accent-brand" checked={l.required} onChange={(e) => update(l.key, { required: e.target.checked })} aria-label="Required" /></td>
                  <td>
                    {editable && (
                      <button type="button" className="text-muted hover:text-danger" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setDirty(true); }} aria-label="Remove line">✕</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-line font-semibold [&_td]:px-2 [&_td]:py-2">
              <td colSpan={7} className="text-right">{dirty ? "Total (unsaved)" : "Total"}</td>
              <td className="tabular-nums">{formatUsd(total)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editable && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={add} disabled={dancers.length === 0}>+ Add line</Button>
          <Button
            type="button"
            disabled={!dirty || pending}
            onClick={() =>
              start(async () => {
                const r = await save(lines);
                if (r.error) setMsg({ tone: "danger", text: r.error });
                else if (r.lines) {
                  setLines(r.lines);
                  setDirty(false);
                  setMsg({ tone: "ok", text: "Lines saved." });
                }
              })
            }
          >
            {pending ? "Saving…" : "Save lines"}
          </Button>
          <span className="self-center text-xs text-muted">Leave Unit $ blank to use the catalog price (filled in when you send for approval).</span>
        </div>
      )}
    </div>
  );
}
