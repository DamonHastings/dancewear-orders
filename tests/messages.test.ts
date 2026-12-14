import { describe, expect, it } from "vitest";
import { billEmail, quoteEmail, studioAlertEmail, supplierOrderEmail, type SupplierLine } from "@/lib/messages";

const ctx = { orgName: "Stambusky Studios", siteUrl: "https://orders.example.com", venmoHandle: "Studio-Boosters" };
const order = { id: "o1", code: "ABCDE", total_cents: 6500, tax_cents: 0, family_note: "Hoodies run small <3", window_title: "Fall 2026", family_label: "Rodriguez family" };
const line = (over: Partial<SupplierLine> = {}): SupplierLine => ({
  dancer_id: "d1", dancer_first: "Maya", dancer_last: "Rodriguez", item_name: "Studio T-shirt", size_label: "M", size_group: "youth",
  color: null, qty: 2, printed_name: "MAYA", embroidery: false, embroidery_text: null, unit_price_cents: 2000, order_code: "ABCDE", style_code: null, ...over,
});

describe("emails", () => {
  it("quote lists each dancer's lines with prices and links to approve", () => {
    const e = quoteEmail(order, [line(), line({ dancer_id: "d2", dancer_first: "Sofia", item_name: "Leggings", qty: 1, unit_price_cents: 2500, printed_name: null })], ctx);
    expect(e.subject).toContain("$65");
    expect(e.text).toContain("Maya Rodriguez");
    expect(e.text).toContain("Sofia Rodriguez");
    expect(e.text).toContain("Youth M · Printed: MAYA");
    expect(e.text).toContain("$40");
    expect(e.html).toContain("https://orders.example.com/order/review");
    expect(e.html).toContain("Hoodies run small &lt;3");
  });

  it("shows subtotal and sales tax when the order has tax", () => {
    const e = quoteEmail({ ...order, total_cents: 7101, tax_cents: 601 }, [line()], ctx);
    expect(e.text).toContain("Subtotal: $65\nSales tax: $6.01\nTotal: $71.01");
    expect(e.html).toContain("Sales tax: $6.01");
    expect(quoteEmail(order, [line()], ctx).text).not.toContain("Sales tax");
  });

  it("bill includes Venmo instructions with the order code", () => {
    const e = billEmail(order, [line()], ctx);
    expect(e.text).toContain("@Studio-Boosters");
    expect(e.text).toContain("Dancewear order #ABCDE");
    expect(e.html).toContain("/order/pay");
  });

  it("approval alert says whether the bill was emailed", () => {
    expect(studioAlertEmail("approved", order, ctx).text).toContain("We emailed them the bill for $65.");
    expect(studioAlertEmail("approved_bill_not_sent", order, ctx).text).toContain("use Resend bill");
  });

  it("supplier packet has a CSV row per line with printed names and is formula-safe", () => {
    const e = supplierOrderEmail("InkMonkey", "Fall 2026", [line(), line({ printed_name: "=HYPERLINK()", size_group: "adult", size_label: "XL" })], ctx, null);
    const rows = e.csv.split("\r\n");
    expect(rows[0]).toBe("Item,Style,Youth/Adult,Size,Color,Qty,Printed name,Embroidery,Dancer,Order");
    expect(rows[1]).toBe("Studio T-shirt,,Youth,M,,2,MAYA,,Maya Rodriguez,ABCDE");
    expect(rows[2]).toContain("Adult,XL");
    expect(rows[2]).toContain("'=HYPERLINK()");
    expect(e.subject).toContain("4 items");
  });
});
