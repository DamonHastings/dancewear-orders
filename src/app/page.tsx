import { connection } from "next/server";
import { Hero, SiteHeader } from "@/components/SiteHeader";
import { StateForm } from "@/components/StateForm";
import { Badge, ButtonLink, Card, Field, inputClass } from "@/components/ui";
import { currentFamilyId } from "@/lib/auth";
import { getOpenWindow } from "@/lib/catalog";
import { config } from "@/lib/config";
import { getLines, getOrderForFamily, type Order } from "@/lib/orders";
import { formatUsd, STATUS_LABELS } from "@/lib/pricing";
import { dancerName, familyLabel, getFamily } from "@/lib/roster";
import { addMyDancer, addMyEmail, signOut } from "./actions";

export default async function Home() {
  await connection();
  const [familyId, win] = await Promise.all([currentFamilyId(), getOpenWindow()]);
  const family = familyId ? await getFamily(familyId) : null;
  const order = family && win ? await getOrderForFamily(win.id, family.id) : null;
  const lineCount = order ? (await getLines(order.id)).length : 0;

  return (
    <main className="flex flex-1 flex-col">
      <SiteHeader
        right={
          family && (
            <form action={signOut}>
              <button className="text-sm text-muted hover:text-ink">Sign out</button>
            </form>
          )
        }
      />
      <Hero>
        <p className="text-xs font-medium tracking-wider text-brand uppercase">Studio dancewear</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{win ? win.title : "Dancewear orders"}</h1>
        {win?.closes_at && (
          <p className="mt-2 text-muted">
            Order by <strong className="text-ink">{new Date(`${win.closes_at}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</strong>
          </p>
        )}
        {win?.notes && <p className="mt-3 max-w-prose whitespace-pre-line">{win.notes}</p>}
      </Hero>

      <div className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-4 pt-6 pb-12">
        {!family ? (
          <Card className="p-5">
            <h2 className="text-xl font-semibold tracking-tight">Order for all your dancers in one place</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-muted">
              <li>Pick items and sizes for each dancer.</li>
              <li>The studio checks sizes and emails you the prices to approve.</li>
              <li>Once you approve, you&apos;ll get a bill to pay by Venmo or PayPal.</li>
            </ol>
            <ButtonLink href="/signin" size="lg" className="mt-5 w-full">Sign in with your email</ButtonLink>
          </Card>
        ) : (
          <>
            <p className="text-muted">Signed in as the <strong className="text-ink">{familyLabel(family)}</strong>.</p>
            {win ? (
              <NextStep order={order} lineCount={lineCount} hasDancers={family.dancers.length > 0} />
            ) : (
              <Card className="p-5">
                <p>Ordering is closed right now. We&apos;ll email you when the next order form opens.</p>
              </Card>
            )}

            <section>
              <h2 className="mb-2 text-base font-semibold">Your dancers</h2>
              <Card className="divide-y divide-line">
                {family.dancers.length === 0 && <p className="px-4 py-3 text-muted">No dancers yet. Add yours below.</p>}
                {family.dancers.map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-4 py-3">
                    <span className="font-medium">{dancerName(d)}</span>
                    {d.team && <Badge>{d.team}</Badge>}
                  </div>
                ))}
              </Card>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-brand">Add a dancer</summary>
                <StateForm action={addMyDancer} submitLabel="Add dancer" className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="First name"><input name="first_name" required className={inputClass} /></Field>
                    <Field label="Last name"><input name="last_name" className={inputClass} /></Field>
                  </div>
                  <Field label="Goes by (optional)"><input name="nickname" placeholder="Nickname, if different" className={inputClass} /></Field>
                </StateForm>
              </details>
            </section>

            <section>
              <h2 className="mb-2 text-base font-semibold">Who gets order emails</h2>
              <Card className="divide-y divide-line">
                {family.contacts.map((c) => (
                  <div key={c.id} className="px-4 py-3">{c.email}</div>
                ))}
              </Card>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-brand">Add another parent&apos;s email</summary>
                <StateForm action={addMyEmail} submitLabel="Add email" className="mt-3 space-y-3">
                  <Field label="Email"><input name="email" type="email" required className={inputClass} /></Field>
                </StateForm>
              </details>
            </section>
          </>
        )}
      </div>
      <footer className="mx-auto w-full max-w-2xl px-4 pb-8 text-center text-xs text-muted">{config.orgName}</footer>
    </main>
  );
}

function NextStep({ order, lineCount, hasDancers }: { order: Order | null; lineCount: number; hasDancers: boolean }) {
  const status = order?.status ?? "draft";
  const steps: Record<string, { body: string; href: string; cta: string }> = {
    draft: lineCount
      ? { body: `You have ${lineCount} item${lineCount === 1 ? "" : "s"} picked but haven't submitted yet.`, href: "/order", cta: "Finish your order" }
      : { body: "Pick dancewear and sizes for each of your dancers.", href: "/order", cta: "Start your order" },
    submitted: { body: "The studio is checking sizes and prices. We'll email you to approve.", href: "/order/review", cta: "View your order" },
    quoted: { body: `Your order is priced at ${formatUsd(order?.total_cents ?? 0)}. Please approve it or ask for changes.`, href: "/order/review", cta: "Review and approve" },
    changes_requested: { body: "You asked for changes. Edit your order and resubmit, or wait for the studio to update it.", href: "/order", cta: "Edit your order" },
    approved: { body: "Thanks for approving! We'll send your bill soon.", href: "/order/review", cta: "View your order" },
    billed: { body: `Your bill is ready: ${formatUsd(order?.total_cents ?? 0)}.`, href: "/order/pay", cta: "Pay now" },
    paid: { body: "Paid, thank you! We'll let you know when it arrives.", href: "/order/review", cta: "View your order" },
    ordered: { body: "Your dancewear has been ordered. We'll let you know when it arrives.", href: "/order/review", cta: "View your order" },
    cancelled: { body: "This order was cancelled. Contact the studio with questions.", href: "/order/review", cta: "View your order" },
  };
  const s = steps[status];
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 bg-brand-soft px-5 py-3">
        <span className="text-sm font-medium text-brand-strong">Your order{order && order.status !== "draft" ? ` #${order.code}` : ""}</span>
        <Badge tone={status === "quoted" || status === "billed" ? "warn" : status === "paid" || status === "ordered" ? "ok" : "brand"}>{STATUS_LABELS[status]}</Badge>
      </div>
      <div className="p-5">
        <p>{hasDancers || status !== "draft" ? s.body : "Add your dancer below to start an order."}</p>
        {(hasDancers || status !== "draft") && <ButtonLink href={s.href} size="lg" className="mt-4 w-full">{s.cta}</ButtonLink>}
      </div>
    </Card>
  );
}
