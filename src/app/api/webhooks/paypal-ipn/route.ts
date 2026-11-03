import { after, type NextRequest } from "next/server";
import { config } from "@/lib/config";
import { notifyPaid } from "@/lib/notify";
import { getOrder, logEvent, markOrderPaid, markRefunded } from "@/lib/orders";
import { describeIpn, evaluateIpn } from "@/lib/payments/paypal-link";

/**
 * PayPal Instant Payment Notification. Anyone can POST here, so nothing is
 * trusted until PayPal confirms the exact message back to us ("VERIFIED"),
 * and then the receiver, currency, and amount are checked against the order.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!config.paypalEmail || !raw) return new Response("ignored", { status: 200 });

  const verify = await fetch("https://ipnpb.paypal.com/cgi-bin/webscr", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "dancewear-ipn" },
    body: `cmd=_notify-validate&${raw}`,
    cache: "no-store",
  });
  const ipn = Object.fromEntries(new URLSearchParams(raw));
  const verdict = (await verify.text()).trim();
  if (verdict !== "VERIFIED") {
    console.warn(`paypal-ipn: not verified (${verdict || verify.status}) status=${ipn.payment_status} txn=${ipn.txn_id}`);
    return new Response("not verified", { status: 400 });
  }

  const order = ipn.custom ? await getOrder(ipn.custom) : null;
  // Always 200 from here on, or PayPal keeps retrying a message we understood.
  if (!order) {
    console.warn(`paypal-ipn: unknown order custom=${ipn.custom} status=${ipn.payment_status} txn=${ipn.txn_id}`);
    return new Response("unknown order", { status: 200 });
  }

  const decision = evaluateIpn(ipn, { total_cents: order.total_cents, status: order.status === "ordered" ? "paid" : order.status }, config.paypalEmail);
  const summary = describeIpn(ipn, decision);
  console.info(`paypal-ipn: order ${order.code} ${summary}`);
  if (decision.action === "confirm") {
    const result = await markOrderPaid(order.id, { method: "paypal_link", ref: decision.paymentRef, actor: "system" });
    if (result.ok) after(() => notifyPaid(order.id));
    else if (result.reason === "not_billed") await logEvent(order.id, "paypal", "system", "PayPal payment arrived before the bill was sent. Check it and mark paid by hand.");
  } else if (decision.action === "refund") {
    await markRefunded(order.id, decision.note, "system");
  }
  // Every verified notice leaves a trace on the order's timeline.
  await logEvent(order.id, "paypal", "system", decision.action === "flag" ? `${decision.note}\n${summary}` : summary);
  return new Response("ok", { status: 200 });
}
