import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { OrderBuilder } from "@/components/OrderBuilder";
import { Page } from "@/components/SiteHeader";
import { Notice } from "@/components/ui";
import { requireFamily } from "@/lib/auth";
import { toBuilderLine } from "@/lib/builder";
import { getOpenWindow, listItems } from "@/lib/catalog";
import { getEvents, getLines, getOrderForFamily } from "@/lib/orders";
import { familyCanEdit } from "@/lib/pricing";
import { getFamily } from "@/lib/roster";
import { saveOrder } from "../actions";

export const metadata: Metadata = { title: "Your order" };

export default async function OrderPage() {
  await connection();
  const familyId = await requireFamily();
  const [family, win] = await Promise.all([getFamily(familyId), getOpenWindow()]);
  if (!family) redirect("/signin");
  if (!win) return <Page><Notice>Ordering is closed right now.</Notice></Page>;
  const order = await getOrderForFamily(win.id, familyId);
  if (order && !familyCanEdit(order.status)) redirect("/order/review");
  const [items, lines, events] = await Promise.all([
    listItems(win.id, { activeOnly: true }),
    order ? getLines(order.id) : [],
    order ? getEvents(order.id) : [],
  ]);
  const lastRequest = order?.status === "changes_requested" ? events.filter((e) => e.kind === "changes_requested").at(-1) : null;

  return (
    <Page>
      <h1 className="text-2xl font-semibold tracking-tight">{win.title}</h1>
      <p className="mt-1 mb-4 text-muted">Pick items and sizes for each dancer. Need two sizes of something? Add another size. Nothing is charged until you approve the prices.</p>
      {lastRequest && (
        <div className="mb-4">
          <Notice>
            You asked for changes{lastRequest.body ? <>: &ldquo;{lastRequest.body}&rdquo;</> : "."} Make edits here and submit again, or wait for the studio to update it.
          </Notice>
        </div>
      )}
      <OrderBuilder
        dancers={family.dancers.map((d) => ({ id: d.id, first_name: d.first_name, last_name: d.last_name, nickname: d.nickname }))}
        items={items.map((i) => ({
          id: i.id,
          name: i.name,
          style_code: i.style_code,
          image_url: i.image_url,
          colors: i.colors,
          price_cents: i.price_cents,
          printed_name: i.printed_name,
          printed_name_fee_cents: i.printed_name_fee_cents,
          embroidery: i.embroidery,
          embroidery_fee_cents: i.embroidery_fee_cents,
          sizes: i.sizes.map((s) => ({ id: s.id, label: s.label, size_group: s.size_group, price_cents: s.price_cents })),
        }))}
        initialLines={lines.map(toBuilderLine)}
        save={saveOrder}
      />
    </Page>
  );
}
