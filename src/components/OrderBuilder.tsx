"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { callName, lineProblem, type BuilderDancer, type BuilderItem, type BuilderLine } from "@/lib/builder";
import { formatUsd } from "@/lib/pricing";
import { Badge, Button, Card, Notice, cx } from "./ui";

type SaveResult = { error?: string; lines?: BuilderLine[] };

let keySeq = 0;
const newKey = () => `new-${Date.now()}-${keySeq++}`;

export function OrderBuilder({
  dancers,
  items,
  initialLines,
  save,
}: {
  dancers: BuilderDancer[];
  items: BuilderItem[];
  initialLines: BuilderLine[];
  save: (input: { lines: BuilderLine[]; submit: boolean }) => Promise<SaveResult>;
}) {
  const [lines, setLines] = useState(initialLines);
  const [active, setActive] = useState(dancers[0]?.id ?? "");
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [pending, startTransition] = useTransition();
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (key: string, patch: Partial<BuilderLine>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setDirty(true);
    setMessage(null);
  };
  const remove = (key: string) => {
    setLines((ls) => ls.filter((l) => l.key !== key));
    setDirty(true);
  };
  const add = (dancer: BuilderDancer, item: BuilderItem) => {
    const sizes = item.sizes;
    setLines((ls) => [
      ...ls,
      {
        key: newKey(),
        dancer_id: dancer.id,
        item_id: item.id,
        size_id: sizes.length === 1 ? sizes[0].id : null,
        color: item.colors[0] ?? null, // the first color unless they pick another
        qty: 1,
        printed_name: null,
        embroidery: false,
        embroidery_text: null,
        required: false,
        source: "family",
      },
    ]);
    setDirty(true);
  };

  const problems = lines.flatMap((l) => {
    const p = lineProblem(l, itemById.get(l.item_id));
    const d = dancers.find((x) => x.id === l.dancer_id);
    return p ? [{ key: l.key, dancerId: l.dancer_id, text: `${d ? callName(d) : "Dancer"}'s ${itemById.get(l.item_id)?.name ?? "item"}: ${p}` }] : [];
  });
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);

  const run = (submit: boolean) => {
    if (submit) {
      setShowProblems(true);
      if (lines.length === 0) return setMessage({ tone: "danger", text: "Add at least one item first." });
      if (problems.length) {
        setActive(problems[0].dancerId);
        return setMessage({ tone: "danger", text: problems[0].text });
      }
    }
    startTransition(async () => {
      const res = await save({ lines, submit });
      if (res?.error) setMessage({ tone: "danger", text: res.error });
      else if (res?.lines) {
        setLines(res.lines);
        setDirty(false);
        setMessage({ tone: "ok", text: "Saved. Submit when you're ready for the studio to review it." });
      }
    });
  };

  if (dancers.length === 0) {
    return <Notice>Add a dancer on the home page first.</Notice>;
  }
  const dancer = dancers.find((d) => d.id === active) ?? dancers[0];

  return (
    <div className="pb-28">
      {dancers.length > 1 && (
        <div className="sticky top-0 z-10 -mx-4 mb-4 flex gap-2 overflow-x-auto bg-canvas/95 px-4 py-2 backdrop-blur">
          {dancers.map((d) => {
            const n = lines.filter((l) => l.dancer_id === d.id).reduce((s, l) => s + l.qty, 0);
            const bad = showProblems && problems.some((p) => p.dancerId === d.id);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setActive(d.id)}
                className={cx(
                  "shrink-0 rounded-full px-4 py-2 text-sm font-medium ring-1",
                  d.id === dancer.id ? "bg-ink text-white ring-ink" : "bg-surface ring-line hover:bg-hover",
                  bad && d.id !== dancer.id && "ring-danger text-danger",
                )}
              >
                {callName(d)} {n > 0 && <span className="opacity-70">({n})</span>}
              </button>
            );
          })}
        </div>
      )}

      <h2 className="mb-3 text-xl font-semibold tracking-tight">For {callName(dancer)}</h2>
      <div className="space-y-3">
        {items.map((item) => {
          const mine = lines.filter((l) => l.dancer_id === dancer.id && l.item_id === item.id);
          const studio = mine.find((l) => l.source === "studio");
          return (
            <Card key={item.id} className={cx("overflow-hidden", mine.length > 0 && "ring-2 ring-brand/40")}>
              <div className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  {item.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.image_url} alt="" className="size-14 shrink-0 rounded-md object-cover ring-1 ring-line" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold">{item.name}</div>
                    <div className="text-sm text-muted">
                      {[item.style_code && `Style ${item.style_code}`, item.price_cents > 0 && formatUsd(item.price_cents)].filter(Boolean).join(" · ")}
                    </div>
                    {studio && (
                      <div className="mt-1">
                        <Badge tone={studio.required ? "brand" : "neutral"}>{studio.required ? "Required by the studio" : "Recommended by the studio"}</Badge>
                      </div>
                    )}
                  </div>
                </div>
                {mine.length === 0 && (
                  <Button type="button" variant="secondary" size="sm" onClick={() => add(dancer, item)}>
                    Add
                  </Button>
                )}
              </div>
              {mine.map((l) => (
                <LineEditor
                  key={l.key}
                  line={l}
                  item={item}
                  dancer={dancer}
                  problem={showProblems ? lineProblem(l, item) : null}
                  onChange={(p) => update(l.key, p)}
                  onRemove={l.required ? undefined : () => remove(l.key)}
                />
              ))}
              {mine.length > 0 && (
                <button type="button" onClick={() => add(dancer, item)} className="w-full border-t border-line px-4 py-2.5 text-left text-sm font-medium text-brand hover:bg-brand-soft/50">
                  + Add another size
                </button>
              )}
            </Card>
          );
        })}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto w-full max-w-2xl space-y-2 px-4 py-3">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <div className="flex items-center gap-2">
            <span className="mr-auto text-sm text-muted">
              {totalQty} item{totalQty === 1 ? "" : "s"}
              {dirty && " · unsaved"}
            </span>
            <Button type="button" variant="secondary" disabled={pending || !dirty} onClick={() => run(false)}>
              Save
            </Button>
            <Button type="button" disabled={pending} onClick={() => run(true)}>
              {pending ? "Saving…" : "Submit for review"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function LineEditor({
  line,
  item,
  dancer,
  problem,
  onChange,
  onRemove,
}: {
  line: BuilderLine;
  item: BuilderItem;
  dancer: BuilderDancer;
  problem: string | null;
  onChange: (p: Partial<BuilderLine>) => void;
  onRemove?: () => void;
}) {
  const groups = (["youth", "adult"] as const).map((g) => ({ g, sizes: item.sizes.filter((s) => s.size_group === g) })).filter((x) => x.sizes.length);
  const chip = (on: boolean) =>
    cx("min-w-11 rounded-md px-2.5 py-2 text-sm font-medium ring-1 transition-colors", on ? "bg-brand text-white ring-brand" : "bg-surface ring-line hover:bg-brand-soft");
  return (
    <div className={cx("space-y-3 border-t border-line bg-canvas/70 px-4 py-3", problem && "bg-danger-soft/40")}>
      {groups.map(({ g, sizes }) => (
        <div key={g}>
          {groups.length > 1 && <div className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{g}</div>}
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`${g} sizes`}>
            {sizes.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={line.size_id === s.id} className={chip(line.size_id === s.id)} onClick={() => onChange({ size_id: s.id })}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ))}

      {item.colors.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">Color</div>
          <div className="flex flex-wrap gap-1.5">
            {item.colors.map((c) => (
              <button key={c} type="button" className={chip(line.color === c)} onClick={() => onChange({ color: c })}>
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {item.printed_name && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={line.printed_name != null}
            onChange={(e) => onChange({ printed_name: e.target.checked ? callName(dancer).toUpperCase() : null })}
          />
          <span>Print a name{item.printed_name_fee_cents > 0 && ` (+${formatUsd(item.printed_name_fee_cents)})`}</span>
          {line.printed_name != null && (
            <input
              value={line.printed_name}
              maxLength={30}
              onChange={(e) => onChange({ printed_name: e.target.value })}
              className="h-9 min-w-0 flex-1 rounded-md bg-surface px-2 ring-1 ring-line outline-none focus:ring-2 focus:ring-brand"
              aria-label="Name to print"
            />
          )}
        </label>
      )}

      {item.embroidery && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={line.embroidery}
            onChange={(e) => onChange({ embroidery: e.target.checked, embroidery_text: e.target.checked ? line.embroidery_text ?? callName(dancer) : null })}
          />
          <span>Embroider{item.embroidery_fee_cents > 0 && ` (+${formatUsd(item.embroidery_fee_cents)})`}</span>
          {line.embroidery && (
            <input
              value={line.embroidery_text ?? ""}
              maxLength={40}
              onChange={(e) => onChange({ embroidery_text: e.target.value })}
              className="h-9 min-w-0 flex-1 rounded-md bg-surface px-2 ring-1 ring-line outline-none focus:ring-2 focus:ring-brand"
              aria-label="Embroidery text"
            />
          )}
        </label>
      )}

      <div className="flex items-center gap-3">
        <span className="text-sm text-muted">Qty</span>
        <div className="flex items-center rounded-md bg-surface ring-1 ring-line">
          <button type="button" className="size-9 text-lg disabled:opacity-30" disabled={line.qty <= 1} onClick={() => onChange({ qty: line.qty - 1 })} aria-label="Fewer">
            −
          </button>
          <span className="w-8 text-center tabular-nums">{line.qty}</span>
          <button type="button" className="size-9 text-lg disabled:opacity-30" disabled={line.qty >= 20} onClick={() => onChange({ qty: line.qty + 1 })} aria-label="More">
            +
          </button>
        </div>
        {problem && <span className="text-sm font-medium text-danger">{problem}</span>}
        {onRemove && (
          <button type="button" onClick={onRemove} className="ml-auto text-sm text-muted hover:text-danger">
            Remove
          </button>
        )}
      </div>
    </div>
  );
}
