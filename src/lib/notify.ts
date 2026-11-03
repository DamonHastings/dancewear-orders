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

/** Returns whether the family email went out (admins see this). */
export async function notifyQuoted(orderId: string): Promise<boolean> {
  const d = await load(orderId);
  if (!d || !d.to.length) return false;
  const ok = await sendEmail({ to: d.to, replyTo: config.emailReplyTo || undefined, ...quoteEmail(d.msg, d.lines, ctx()) });
  await logEvent(orderId, "email", "system", ok ? `Approval email sent to ${d.to.join(", ")}` : "Approval email not sent (email isn't set up)");
  return ok;
}

export async function notifyBilled(orderId: string): Promise<boolean> {
  const d = await load(orderId);
  if (!d || !d.to.length) return false;
  const ok = await sendEmail({ to: d.to, replyTo: config.emailReplyTo || undefined, ...billEmail(d.msg, d.lines, ctx()) });
  await logEvent(orderId, "email", "system", ok ? `Bill sent to ${d.to.join(", ")}` : "Bill email not sent (email isn't set up)");
  return ok;
}

export async function notifyChangesRequested(orderId: string, message: string) {
  const d = await load(orderId);
  if (d) await studio(studioAlertEmail("changes_requested", d.msg, ctx(), message));
}

export async function notifyApproved(orderId: string) {
  const d = await load(orderId);
  if (d) await studio(studioAlertEmail("approved", d.msg, ctx()));
}

export async function notifyPaid(orderId: string) {
  const d = await load(orderId);
  if (!d) return;
  await Promise.all([
    d.to.length ? sendEmail({ to: d.to, ...receiptEmail(d.msg, ctx()) }) : null,
    studio(studioAlertEmail("paid", d.msg, ctx())),
  ]);
}
