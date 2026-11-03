// Email-based PayPal checkout ("Payments Standard"). Needs only the
// recipient's PayPal email: the family is sent to PayPal with the amount and
// order code filled in, and PayPal calls our IPN endpoint when they pay.
// Pure helpers here; the network call to verify an IPN is in the route.

export type PaypalLinkOrder = {
  id: string;
  code: string;
  total_cents: number;
  /** What PayPal shows the payer, e.g. "Fall 2026 dancewear: Rodriguez family". */
  description: string;
};

export function paypalInvoice(order: Pick<PaypalLinkOrder, "id" | "code">): string {
  // PayPal rejects a repeated invoice id for the same seller, so add part of the uuid.
  return `${order.code}-${order.id.slice(0, 8)}`;
}

export function buildPaypalLink(order: PaypalLinkOrder, opts: { email: string; siteUrl: string; returnPath?: string }): string {
  const back = `${opts.siteUrl}${opts.returnPath ?? "/order/pay"}`;
  const params = new URLSearchParams({
    cmd: "_xclick",
    business: opts.email,
    item_name: `${order.description} (#${order.code})`.slice(0, 127),
    amount: (order.total_cents / 100).toFixed(2),
    currency_code: "USD",
    invoice: paypalInvoice(order),
    custom: order.id,
    no_shipping: "1",
    no_note: "1",
    return: `${back}?returned=1`,
    cancel_return: back,
    notify_url: `${opts.siteUrl}/api/webhooks/paypal-ipn`,
  });
  return `https://www.paypal.com/cgi-bin/webscr?${params}`;
}

export type IpnDecision =
  | { action: "confirm"; paymentRef: string }
  | { action: "refund"; note: string }
  | { action: "flag"; note: string }
  | { action: "ignore"; reason: string };

/**
 * Decide what a (already PayPal-verified) IPN means for an order. Guards
 * against the classic IPN mistakes: wrong recipient, wrong currency, or an
 * amount lower than what the order costs.
 */
export function evaluateIpn(
  ipn: Record<string, string>,
  order: { total_cents: number; status: string },
  expectedEmail: string,
): IpnDecision {
  const receiver = (ipn.receiver_email || ipn.business || "").toLowerCase();
  if (receiver !== expectedEmail.toLowerCase()) return { action: "ignore", reason: "wrong receiver" };

  const status = ipn.payment_status;
  const txn = ipn.txn_id || "";
  if (status === "Refunded" || status === "Reversed") {
    return order.status === "paid" ? { action: "refund", note: `PayPal ${status.toLowerCase()} ${txn}` } : { action: "ignore", reason: "not paid" };
  }
  if (status !== "Completed") return { action: "ignore", reason: `status ${status}` };
  if (ipn.mc_currency !== "USD") return { action: "flag", note: `PayPal payment ${txn} was in ${ipn.mc_currency}, not USD. Check it by hand.` };

  const grossCents = Math.round(Number(ipn.mc_gross) * 100);
  if (!Number.isFinite(grossCents) || grossCents < order.total_cents) {
    return { action: "flag", note: `PayPal payment ${txn} was $${ipn.mc_gross}, less than the order total. Check it by hand.` };
  }
  return { action: "confirm", paymentRef: txn };
}

/**
 * One-line, PII-free summary of a PayPal notification and what we did with
 * it, for the order's admin note and the logs. Payer name and email are
 * deliberately left out.
 */
export function describeIpn(ipn: Record<string, string>, decision: IpnDecision, at: Date = new Date()): string {
  const status = ipn.payment_status || "unknown status";
  const reason = ipn.pending_reason ? ` (${ipn.pending_reason})` : ipn.reason_code ? ` (${ipn.reason_code})` : "";
  const amount = ipn.mc_gross ? ` $${ipn.mc_gross} ${ipn.mc_currency ?? ""}`.trimEnd() : "";
  const outcome =
    decision.action === "confirm"
      ? "marked paid"
      : decision.action === "refund"
        ? "marked refunded"
        : decision.action === "flag"
          ? "needs a manual check"
          : status === "Pending"
            ? "waiting for PayPal to complete it; mark paid by hand once it shows as completed in PayPal"
            : `no change (${decision.reason})`;
  return `[${at.toISOString().slice(0, 16).replace("T", " ")} UTC] PayPal notice: ${status}${reason}${amount}, txn ${ipn.txn_id || "?"} → ${outcome}`;
}
