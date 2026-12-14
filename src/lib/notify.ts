import "server-only";
import { config } from "./config";
import { sendEmail } from "./email";
import { billEmail, orderReceivedEmail, quoteEmail, receiptEmail, signInEmail, studioAlertEmail, type Ctx, type MsgOrder } from "./messages";
import { getLines, getOrder, logEvent } from "./orders";
import { familyLabel, getFamily } from "./roster";
import { getWindow } from "./catalog";

function ctx(): Ctx {
  return { orgName: config.orgName, siteUrl: config.siteUrl, venmoHandle: config.venmoHandle };
}

async function load(orderId: string) {
  const o = await getOrder(orderId);
  if (!o) return null;
  const [family, win, lines] = await Promise.all([getFamily(o.family_id), getWindow(o.window_id), getLines(orderId)]);
  if (!family) return null;
  const msg: MsgOrder = {
    id: o.id,
    code: o.code,
    total_cents: o.total_cents,
    tax_cents: o.tax_cents,
    family_note: o.family_note,
    window_title: win?.title ?? "dancewear",
    family_label: familyLabel(family),
  };
  return { msg, lines, to: family.contacts.map((c) => c.email) };
}

function studio(email: { subject: string; text: string; html: string }) {
  return config.studioNotifyEmails.length ? sendEmail({ to: config.studioNotifyEmails, ...email }) : null;
}

export async function sendSignInLink(email: string, token: string) {
  await sendEmail({ to: email, ...signInEmail(`${config.siteUrl}/signin/verify?token=${encodeURIComponent(token)}`, ctx()) });
}

export async function notifySubmitted(orderId: string) {
  const d = await load(orderId);
  if (!d) return;
  await Promise.all([
    d.to.length ? sendEmail({ to: d.to, ...orderReceivedEmail(d.msg, d.lines, ctx()) }) : null,
    studio(studioAlertEmail("submitted", d.msg, ctx())),
  ]);
}

/** What happened to a family email, for the admin's message: sent, no parent email on file, or email not set up. */
export type FamilySend = "sent" | "no_email" | "off";

/** Emails the family the prices to approve. */
export async function notifyQuoted(orderId: string): Promise<FamilySend> {
  const d = await load(orderId);
  if (!d) return "off";
  if (!d.to.length) {
    await logEvent(orderId, "email", "system", "Approval email not sent: no parent email on file");
    return "no_email";
  }
  const ok = await sendEmail({ to: d.to, replyTo: config.emailReplyTo || undefined, ...quoteEmail(d.msg, d.lines, ctx()) });
  await logEvent(orderId, "email", "system", ok ? `Approval email sent to ${d.to.join(", ")}` : "Approval email not sent (email isn't set up)");
  return ok ? "sent" : "off";
}

/** Emails the family the bill. */
export async function notifyBilled(orderId: string): Promise<FamilySend> {
  const d = await load(orderId);
  if (!d) return "off";
  if (!d.to.length) {
    await logEvent(orderId, "email", "system", "Bill not emailed: no parent email on file");
    return "no_email";
  }
  const ok = await sendEmail({ to: d.to, replyTo: config.emailReplyTo || undefined, ...billEmail(d.msg, d.lines, ctx()) });
  await logEvent(orderId, "email", "system", ok ? `Bill sent to ${d.to.join(", ")}` : "Bill email not sent (email isn't set up)");
  return ok ? "sent" : "off";
}

export async function notifyChangesRequested(orderId: string, message: string) {
  const d = await load(orderId);
  if (d) await studio(studioAlertEmail("changes_requested", d.msg, ctx(), message));
}

/** After a family approves: emails them the bill, then tells the studio, including whether the bill went out. */
export async function notifyApproved(orderId: string) {
  const sent = await notifyBilled(orderId);
  const d = await load(orderId);
  if (d) await studio(studioAlertEmail(sent === "sent" ? "approved" : "approved_bill_not_sent", d.msg, ctx()));
}

export async function notifyPaid(orderId: string) {
  const d = await load(orderId);
  if (!d) return;
  await Promise.all([
    d.to.length ? sendEmail({ to: d.to, ...receiptEmail(d.msg, ctx()) }) : null,
    studio(studioAlertEmail("paid", d.msg, ctx())),
  ]);
}
