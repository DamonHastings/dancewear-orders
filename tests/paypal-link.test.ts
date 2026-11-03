import { describe, expect, it } from "vitest";
import { buildPaypalLink, evaluateIpn } from "@/lib/payments/paypal-link";

const order = { id: "8dc6e293-8501-48c6-b139-946008e007f1", code: "V9KZ", total_cents: 1789, description: "Fall 2026 dancewear: Rodriguez family" };
const EMAIL = "teampoprocks@yahoo.com";

describe("PayPal link", () => {
  it("prefills recipient, exact amount, and order reference", () => {
    const url = new URL(buildPaypalLink(order, { email: EMAIL, siteUrl: "https://popdates.example.com" }));
    expect(url.origin + url.pathname).toBe("https://www.paypal.com/cgi-bin/webscr");
    const q = url.searchParams;
    expect(q.get("business")).toBe(EMAIL);
    expect(q.get("amount")).toBe("17.89");
    expect(q.get("currency_code")).toBe("USD");
    expect(q.get("custom")).toBe(order.id);
    expect(q.get("invoice")).toBe("V9KZ-8dc6e293");
    expect(q.get("notify_url")).toBe("https://popdates.example.com/api/webhooks/paypal-ipn");
    expect(q.get("return")).toBe("https://popdates.example.com/order/pay?returned=1");
    expect(q.get("item_name")).toBe("Fall 2026 dancewear: Rodriguez family (#V9KZ)");
  });
});

describe("IPN decisions", () => {
  const pending = { total_cents: 1789, status: "pending" };
  const good = { receiver_email: EMAIL, payment_status: "Completed", mc_currency: "USD", mc_gross: "17.89", txn_id: "TX1" };

  it("confirms a completed payment for the full amount", () => {
    expect(evaluateIpn(good, pending, EMAIL)).toEqual({ action: "confirm", paymentRef: "TX1" });
    expect(evaluateIpn({ ...good, receiver_email: "TeamPopRocks@Yahoo.com", mc_gross: "20.00" }, pending, EMAIL).action).toBe("confirm");
  });

  it("ignores payments sent to someone else", () => {
    expect(evaluateIpn({ ...good, receiver_email: "attacker@example.com" }, pending, EMAIL).action).toBe("ignore");
  });

  it("flags underpayments and wrong currency instead of confirming", () => {
    expect(evaluateIpn({ ...good, mc_gross: "0.01" }, pending, EMAIL).action).toBe("flag");
    expect(evaluateIpn({ ...good, mc_currency: "MXN" }, pending, EMAIL).action).toBe("flag");
    expect(evaluateIpn({ ...good, mc_gross: "abc" }, pending, EMAIL).action).toBe("flag");
  });

  it("ignores pending payments (e.g. eChecks) until they complete", () => {
    expect(evaluateIpn({ ...good, payment_status: "Pending" }, pending, EMAIL).action).toBe("ignore");
  });

  it("refunds only orders that were paid", () => {
    expect(evaluateIpn({ ...good, payment_status: "Refunded" }, { ...pending, status: "paid" }, EMAIL).action).toBe("refund");
    expect(evaluateIpn({ ...good, payment_status: "Refunded" }, pending, EMAIL).action).toBe("ignore");
  });
});

import { describeIpn } from "@/lib/payments/paypal-link";

describe("IPN summaries", () => {
  const at = new Date("2026-10-03T18:12:00Z");
  it("explains a pending payment and what to do", () => {
    const ipn = { payment_status: "Pending", pending_reason: "paymentreview", mc_gross: "122.78", mc_currency: "USD", txn_id: "TX9", payer_email: "donor@example.com", first_name: "Pat" };
    const line = describeIpn(ipn, evaluateIpn({ ...ipn, receiver_email: EMAIL }, { total_cents: 12278, status: "pending" }, EMAIL), at);
    expect(line).toBe("[2026-10-03 18:12 UTC] PayPal notice: Pending (paymentreview) $122.78 USD, txn TX9 → waiting for PayPal to complete it; mark paid by hand once it shows as completed in PayPal");
  });
  it("never includes payer details", () => {
    const ipn = { receiver_email: EMAIL, payment_status: "Completed", mc_currency: "USD", mc_gross: "17.89", txn_id: "TX1", payer_email: "donor@example.com", first_name: "Pat", last_name: "Donor" };
    const line = describeIpn(ipn, { action: "confirm", paymentRef: "TX1" }, at);
    expect(line).toContain("marked paid");
    expect(line).not.toMatch(/donor@example|Pat|Donor/);
  });
});
