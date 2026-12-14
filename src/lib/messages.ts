// Email content. Pure functions so they're easy to test.
import { groupByDancer, lineDetails, money, toCsv, type DisplayLine } from "./format";
import { formatUsd } from "./pricing";

export type Email = { subject: string; text: string; html: string };
export type Ctx = { orgName: string; siteUrl: string; venmoHandle: string };
export type MsgOrder = { id: string; code: string; total_cents: number; tax_cents: number; family_note: string | null; window_title: string; family_label: string };

const BRAND = "#12807a";
const INK = "#1b1b22";
const MUTED = "#62626f";

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function layout(ctx: Ctx, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f3f3fc;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f3fc;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e4f2;border-radius:8px;">
<tr><td style="padding:20px 24px 0;font-family:Helvetica,Arial,sans-serif;font-size:16px;color:#811cce;letter-spacing:0.5px;">${escapeHtml(ctx.orgName)}</td></tr>
<tr><td style="padding:12px 24px 24px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:${INK};">${bodyHtml}</td></tr>
</table></td></tr></table></body></html>`;
}

function button(href: string, label: string, color = BRAND) {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:6px;margin:0 8px 8px 0;">${escapeHtml(label)}</a>`;
}

function heading(text: string) {
  return `<p style="margin:0 0 12px;font-size:22px;font-weight:300;">${escapeHtml(text)}</p>`;
}

/** Per-dancer table of lines, with prices when known. */
function linesHtml(lines: DisplayLine[], withPrices: boolean): string {
  return groupByDancer(lines).map((g) => `
<p style="margin:16px 0 4px;font-weight:600;">${escapeHtml(g.name)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-top:1px solid #e3e4f2;">
${g.lines.map((l) => `<tr>
  <td style="padding:6px 8px 6px 0;border-bottom:1px solid #f0f0f6;vertical-align:top;">${escapeHtml(l.item_name)}${l.qty > 1 ? ` × ${l.qty}` : ""}<br><span style="color:${MUTED};font-size:13px;">${escapeHtml(lineDetails(l))}</span></td>
  ${withPrices ? `<td align="right" style="padding:6px 0;border-bottom:1px solid #f0f0f6;vertical-align:top;white-space:nowrap;">${escapeHtml(money(l.unit_price_cents == null ? null : l.unit_price_cents * l.qty))}</td>` : ""}
</tr>`).join("")}
</table>`).join("");
}

function linesText(lines: DisplayLine[], withPrices: boolean): string {
  return groupByDancer(lines).map((g) => [
    g.name,
    ...g.lines.map((l) => `  - ${l.item_name}${l.qty > 1 ? ` x${l.qty}` : ""} (${lineDetails(l)})${withPrices ? `  ${money(l.unit_price_cents == null ? null : l.unit_price_cents * l.qty)}` : ""}`),
  ].join("\n")).join("\n");
}

function totalRow(o: MsgOrder) {
  const tax = o.tax_cents
    ? `<p style="margin:16px 0 0;color:${MUTED};">Subtotal: ${escapeHtml(formatUsd(o.total_cents - o.tax_cents))}<br>Sales tax: ${escapeHtml(formatUsd(o.tax_cents))}</p>`
    : "";
  return `${tax}<p style="margin:${o.tax_cents ? 4 : 16}px 0 16px;font-size:18px;"><strong>Total: ${escapeHtml(formatUsd(o.total_cents))}</strong></p>`;
}

function totalText(o: MsgOrder) {
  const tax = o.tax_cents ? `Subtotal: ${formatUsd(o.total_cents - o.tax_cents)}\nSales tax: ${formatUsd(o.tax_cents)}\n` : "";
  return `${tax}Total: ${formatUsd(o.total_cents)}`;
}

function note(o: MsgOrder) {
  return o.family_note ? `<p style="margin:0 0 16px;padding:12px;background:#f3f3fc;border-radius:6px;">${escapeHtml(o.family_note)}</p>` : "";
}

export function signInEmail(url: string, ctx: Ctx): Email {
  return {
    subject: `Your ${ctx.orgName} sign-in link`,
    text: `Sign in to your dancewear order:\n${url}\n\nThis link works once and expires in 30 minutes. If you didn't ask for it, ignore this email.`,
    html: layout(ctx, `${heading("Sign in to your order")}
<p style="margin:0 0 16px;">Tap the button to sign in. The link works once and expires in 30 minutes.</p>
<p>${button(url, "Sign in")}</p>
<p style="margin:16px 0 0;color:${MUTED};font-size:13px;">If you didn't ask for this, you can ignore it.</p>`),
  };
}

export function orderReceivedEmail(o: MsgOrder, lines: DisplayLine[], ctx: Ctx): Email {
  const url = `${ctx.siteUrl}/order/review`;
  return {
    subject: `We got your dancewear order (#${o.code})`,
    text: `Thanks! We received your ${o.window_title} order:\n\n${linesText(lines, false)}\n\nThe studio will confirm prices and email you to approve it.\n${url}`,
    html: layout(ctx, `${heading("We got your order")}
<p style="margin:0 0 8px;">Thanks! Here's what you picked for ${escapeHtml(o.window_title)}. The studio will confirm prices and email you to approve it.</p>
${linesHtml(lines, false)}
<p style="margin:20px 0 0;">${button(url, "View your order")}</p>
<p style="margin:8px 0 0;color:${MUTED};font-size:13px;">Order #${escapeHtml(o.code)}</p>`),
  };
}

export function quoteEmail(o: MsgOrder, lines: DisplayLine[], ctx: Ctx): Email {
  const url = `${ctx.siteUrl}/order/review`;
  return {
    subject: `Please approve your dancewear order: ${formatUsd(o.total_cents)} (#${o.code})`,
    text: `Your ${o.window_title} order is priced and ready for your approval.\n\n${linesText(lines, true)}\n\n${totalText(o)}\n${o.family_note ? `\nNote from the studio: ${o.family_note}\n` : ""}\nAny changes? Approve or request changes here:\n${url}\n\nWe'll email your bill as soon as you approve.`,
    html: layout(ctx, `${heading("Your order is ready to approve")}
<p style="margin:0 0 8px;">Here's your ${escapeHtml(o.window_title)} order with prices. Any changes? Let us know. We'll email your bill as soon as you approve.</p>
${note(o)}${linesHtml(lines, true)}${totalRow(o)}
<p>${button(url, "Approve or request changes")}</p>
<p style="margin:8px 0 0;color:${MUTED};font-size:13px;">Order #${escapeHtml(o.code)}</p>`),
  };
}

export function billEmail(o: MsgOrder, lines: DisplayLine[], ctx: Ctx): Email {
  const url = `${ctx.siteUrl}/order/pay`;
  const venmo = ctx.venmoHandle ? `Venmo ${formatUsd(o.total_cents)} to @${ctx.venmoHandle} with the note "Dancewear order #${o.code}", or pay by PayPal or card.` : "Pay by PayPal or card.";
  return {
    subject: `Dancewear bill: ${formatUsd(o.total_cents)} due (#${o.code})`,
    text: `Thanks for approving your ${o.window_title} order. Your total is ${formatUsd(o.total_cents)}.\n\n${venmo}\n\nPay here: ${url}\n\n${linesText(lines, true)}\n\n${totalText(o)}`,
    html: layout(ctx, `${heading(`Your bill: ${formatUsd(o.total_cents)}`)}
<p style="margin:0 0 16px;">Thanks for approving your ${escapeHtml(o.window_title)} order. ${escapeHtml(venmo)}</p>
${note(o)}<p>${button(url, "Pay now")}</p>
${linesHtml(lines, true)}${totalRow(o)}
<p style="margin:8px 0 0;color:${MUTED};font-size:13px;">Order #${escapeHtml(o.code)}</p>`),
  };
}

export function receiptEmail(o: MsgOrder, ctx: Ctx): Email {
  return {
    subject: `Payment received, thank you! (#${o.code})`,
    text: `We received your ${formatUsd(o.total_cents)} payment for your ${o.window_title} order. We'll let you know when it arrives.\n${ctx.siteUrl}/order/review`,
    html: layout(ctx, `${heading("Thank you!")}
<p style="margin:0 0 16px;">We received your <strong>${escapeHtml(formatUsd(o.total_cents))}</strong> payment for your ${escapeHtml(o.window_title)} order. We'll let you know when it arrives.</p>
<p>${button(`${ctx.siteUrl}/order/review`, "View your order")}</p>`),
  };
}

/** Alerts to the studio: new order, change request, approval, payment. */
export function studioAlertEmail(kind: "submitted" | "changes_requested" | "approved" | "approved_bill_not_sent" | "paid", o: MsgOrder, ctx: Ctx, message?: string | null): Email {
  const url = `${ctx.siteUrl}/admin/orders/${o.id}`;
  const what = {
    submitted: ["New order", "submitted an order. Review sizes and prices, then send it for approval."],
    changes_requested: ["Change request", "asked for changes to their order."],
    approved: ["Order approved", `approved their order. We emailed them the bill for ${formatUsd(o.total_cents)}.`],
    approved_bill_not_sent: ["Order approved, bill not emailed", `approved their order, but the ${formatUsd(o.total_cents)} bill couldn't be emailed. Check the parent email, then use Resend bill.`],
    paid: ["Payment received", `paid ${formatUsd(o.total_cents)}.`],
  }[kind];
  return {
    subject: `${what[0]}: ${o.family_label} (#${o.code})`,
    text: `${o.family_label} ${what[1]}${message ? `\n\nTheir message:\n${message}` : ""}\n\n${url}`,
    html: layout(ctx, `${heading(what[0])}
<p style="margin:0 0 16px;"><strong>${escapeHtml(o.family_label)}</strong> ${escapeHtml(what[1])}</p>
${message ? `<p style="margin:0 0 16px;padding:12px;background:#fff3dc;border-radius:6px;white-space:pre-wrap;">${escapeHtml(message)}</p>` : ""}
<p>${button(url, "Open in admin")}</p>`),
  };
}

export type SupplierLine = DisplayLine & { order_code: string; style_code: string | null };

/** InkMonkey (or any emailed supplier) order: a table per item + CSV rows. */
export function supplierOrderEmail(supplierName: string, windowTitle: string, lines: SupplierLine[], ctx: Ctx, note: string | null): Email & { csv: string } {
  const rows = lines.map((l) => [l.item_name, l.style_code ?? "", l.size_group === "adult" ? "Adult" : "Youth", l.size_label ?? "", l.color ?? "", l.qty,
    l.printed_name ?? "", l.embroidery ? l.embroidery_text ?? "yes" : "", [l.dancer_first, l.dancer_last].filter(Boolean).join(" "), l.order_code]);
  const header = ["Item", "Style", "Youth/Adult", "Size", "Color", "Qty", "Printed name", "Embroidery", "Dancer", "Order"];
  const csv = toCsv([header, ...rows]);
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const table = `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:13px;border-collapse:collapse;width:100%;">
<tr>${header.slice(0, 8).concat("Dancer").map((h) => `<th align="left" style="padding:6px;border-bottom:2px solid #e3e4f2;">${h}</th>`).join("")}</tr>
${rows.map((r) => `<tr>${[r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8]].map((c) => `<td style="padding:6px;border-bottom:1px solid #f0f0f6;">${escapeHtml(String(c))}</td>`).join("")}</tr>`).join("")}
</table>`;
  return {
    subject: `${ctx.orgName} order: ${windowTitle} (${totalQty} items)`,
    text: `Hi ${supplierName},\n\nHere's the ${windowTitle} order from ${ctx.orgName}: ${totalQty} items. The full list is attached as a CSV.${note ? `\n\n${note}` : ""}\n\nThank you!`,
    html: layout(ctx, `${heading(`Order: ${windowTitle}`)}
<p style="margin:0 0 16px;">Hi ${escapeHtml(supplierName)}, here's the order from ${escapeHtml(ctx.orgName)}: <strong>${totalQty} items</strong>. The same list is attached as a CSV.</p>
${note ? `<p style="margin:0 0 16px;padding:12px;background:#f3f3fc;border-radius:6px;white-space:pre-wrap;">${escapeHtml(note)}</p>` : ""}
${table}
<p style="margin:16px 0 0;">Thank you!</p>`),
    csv,
  };
}
