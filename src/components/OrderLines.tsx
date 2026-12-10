import { groupByDancer, lineDetails, money, type DisplayLine } from "@/lib/format";
import { formatUsd } from "@/lib/pricing";
import { Badge, Card } from "./ui";

/** Read-only per-dancer list of order lines, with prices when known. */
export function OrderLines({ lines, withPrices, total, tax = 0 }: { lines: (DisplayLine & { id: string; required?: boolean; source?: string })[]; withPrices: boolean; total?: number; tax?: number }) {
  if (lines.length === 0) return <p className="text-muted">No items yet.</p>;
  return (
    <div className="space-y-4">
      {groupByDancer(lines).map((g) => (
        <Card key={g.dancerId} className="overflow-hidden">
          <div className="flex items-baseline justify-between border-b border-line bg-canvas px-4 py-2.5">
            <span className="font-semibold">{g.name}</span>
            {withPrices && <span className="text-sm text-muted tabular-nums">{formatUsd(g.subtotal)}</span>}
          </div>
          <ul className="divide-y divide-line">
            {g.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                <div>
                  <div className="font-medium">
                    {l.item_name}
                    {l.qty > 1 && <span className="text-muted"> × {l.qty}</span>}
                    {l.required && <span className="ml-2"><Badge tone="brand">Required</Badge></span>}
                  </div>
                  <div className="text-sm text-muted">{lineDetails(l)}</div>
                </div>
                {withPrices && <div className="shrink-0 tabular-nums">{money(l.unit_price_cents == null ? null : l.unit_price_cents * l.qty)}</div>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {withPrices && total != null && tax > 0 && (
        <div className="space-y-1 px-1 text-sm text-muted">
          <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatUsd(total - tax)}</span></div>
          <div className="flex justify-between"><span>Sales tax</span><span className="tabular-nums">{formatUsd(tax)}</span></div>
        </div>
      )}
      {withPrices && total != null && (
        <div className="flex items-baseline justify-between px-1 text-lg">
          <span className="font-medium">Total</span>
          <span className="text-2xl font-semibold tabular-nums">{formatUsd(total)}</span>
        </div>
      )}
    </div>
  );
}
