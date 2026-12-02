import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import QRCode from "qrcode";
import { AutoRefresh } from "@/components/AutoRefresh";
import { CopyText } from "@/components/CopyText";
import { Page } from "@/components/SiteHeader";
import { ButtonLink, Card, Notice } from "@/components/ui";
import { requireFamily } from "@/lib/auth";
import { getOpenWindow } from "@/lib/catalog";
import { config } from "@/lib/config";
import { getOrderForFamily } from "@/lib/orders";
import { paymentOptions } from "@/lib/payments";
import { buildPaypalLink } from "@/lib/payments/paypal-link";
import { formatUsd } from "@/lib/pricing";

export const metadata: Metadata = { title: "Pay" };

export default async function PayPage(props: PageProps<"/order/pay">) {
  await connection();
  const familyId = await requireFamily();
  const win = await getOpenWindow();
  const order = win ? await getOrderForFamily(win.id, familyId) : null;
  if (!order) redirect("/order");
  const { returned } = await props.searchParams;

  if (order.status === "paid" || order.status === "ordered") {
    return (
      <Page>
        <h1 className="text-2xl font-semibold tracking-tight">Paid, thank you!</h1>
        <p className="mt-2 text-muted">We received your {formatUsd(order.total_cents)} payment for order #{order.code}. We&apos;ll let you know when your dancewear arrives.</p>
        <ButtonLink href="/order/review" variant="secondary" className="mt-5">View your order</ButtonLink>
      </Page>
    );
  }
  if (order.status !== "billed") redirect("/order/review");

  const amount = formatUsd(order.total_cents);
  const options = paymentOptions();
  const note = `Dancewear order #${order.code}`;

  return (
    <Page>
      {returned && <AutoRefresh />}
      <h1 className="text-2xl font-semibold tracking-tight">Pay {amount}</h1>
      <p className="mt-1 mb-5 text-muted">Order #{order.code}. Pick whichever is easiest{options.length > 1 ? `; ${options[0].label} is preferred` : ""}.</p>
      {returned && (
        <div className="mb-5">
          <Notice tone="ok">Thanks! PayPal is letting us know about your payment. This page updates on its own, usually within a minute. If not, we&apos;ll confirm it by hand.</Notice>
        </div>
      )}
      {order.family_note && <Card className="mb-4 p-4 whitespace-pre-line">{order.family_note}</Card>}
      <div className="space-y-4">
        {options.length === 0 && <Notice>Online payment isn&apos;t set up yet. Please pay the studio directly and mention order #{order.code}.</Notice>}
        {await Promise.all(
          options.map(async (opt, i) => {
            if (opt.method === "venmo_manual") {
              const link = `https://venmo.com/?txn=pay&audience=private&recipients=${encodeURIComponent(config.venmoHandle)}&amount=${(order.total_cents / 100).toFixed(2)}&note=${encodeURIComponent(note)}`;
              const qr = await QRCode.toDataURL(link, { margin: 1, width: 400, color: { dark: "#1f1a24" } });
              return (
                <Card key={opt.method} className="overflow-hidden">
                  <div className="flex items-baseline justify-between gap-3 bg-brand-soft px-5 py-3">
                    <span className="text-sm font-medium text-brand-strong">{opt.label}{i === 0 && options.length > 1 ? " (preferred)" : ""}</span>
                    <span className="font-semibold">@{config.venmoHandle}</span>
                  </div>
                  <div className="space-y-4 p-5">
                    <ButtonLink href={link} variant="venmo" size="lg" className="w-full" target="_blank" rel="noopener">Open Venmo</ButtonLink>
                    <div>
                      <div className="mb-1.5 text-sm font-medium">Put this in the Venmo note so we can match your payment:</div>
                      <CopyText text={note} />
                    </div>
                    <div className="flex items-center gap-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={qr} alt={`Venmo QR code for @${config.venmoHandle}`} className="size-24 shrink-0 rounded-lg ring-1 ring-line" />
                      <p className="text-sm text-muted">On a computer? Scan with your phone to open Venmo with the amount and note filled in. {opt.description}</p>
                    </div>
                  </div>
                </Card>
              );
            }
            const link = buildPaypalLink(
              { id: order.id, code: order.code, total_cents: order.total_cents, description: `${config.orgName} dancewear` },
              { email: config.paypalEmail, siteUrl: config.siteUrl, returnPath: "/order/pay" },
            );
            return (
              <Card key={opt.method} className="space-y-3 p-5">
                <div className="text-sm font-medium text-brand-strong">{opt.label}{i === 0 && options.length > 1 ? " (preferred)" : ""}</div>
                <ButtonLink href={link} variant="paypal" size="lg" className="w-full">Pay with PayPal</ButtonLink>
                <p className="text-center text-sm text-muted">{opt.description}</p>
              </Card>
            );
          }),
        )}
      </div>
    </Page>
  );
}
