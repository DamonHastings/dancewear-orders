"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { checkPassword, endAdminSession, requireAdmin, startAdminSession } from "@/lib/auth";
import {
  copyItems,
  createItem,
  createWindow,
  getItem,
  getSupplier,
  getWindow,
  parseSizeList,
  setSizePrices,
  setSizeRun,
  updateItem,
  updateWindow,
  upsertSupplier,
  type ItemInput,
  type WindowStatus,
} from "@/lib/catalog";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { emailConfigured, sendEmail } from "@/lib/email";
import { applyImport, discardImport, dismissForm, getImport, ImportDecision, restoreForm } from "@/lib/form-import";
import { supplierOrderEmail } from "@/lib/messages";
import { notifyBilled, notifyPaid, notifyQuoted } from "@/lib/notify";
import {
  adminSaveLines,
  adminSubmitOrder,
  assignItem,
  billApprovedOrders,
  billOrder,
  cancelOrder,
  bulkApprovalStatuses,
  getLines,
  getOrCreateOrder,
  getOrder,
  markOrderPaid,
  OrderError,
  pendingSupplierLines,
  quoteOrder,
  recordSubmission,
  reopenOrder,
  setAdminNote,
  setOnHold,
  type AdminLineInput,
} from "@/lib/orders";
import { toBuilderLine, type BuilderLine } from "@/lib/builder";
import { ipHash, rateLimit } from "@/lib/request";
import { addDancer, createFamily, importRoster, parseRosterCsv, setFamilyEmails, updateDancer, updateFamily } from "@/lib/roster";
import { isEmail } from "@/lib/text";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const uuid = /^[0-9a-f-]{36}$/i;

/** "$12.50" / "12.5" / "" → cents (null when blank). Throws on junk. */
function cents(v: string, field: string): number | null {
  const s = v.replace(/[$,\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) throw new OrderError(`${field} must be a dollar amount.`);
  return Math.round(n * 100);
}

function back(path: string, msg: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg)}`);
}

async function guard<T>(path: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof OrderError) back(path, `Couldn't do that: ${e.message}`);
    throw e;
  }
}

// --- session -----------------------------------------------------------------------

export async function login(_: unknown, form: FormData): Promise<{ error: string } | undefined> {
  const ip = ipHash(await headers()) ?? "unknown";
  if (!(await rateLimit(`login:${ip}`, 5))) return { error: "Too many attempts. Wait a minute." };
  if (!checkPassword(str(form, "password"))) {
    await new Promise((r) => setTimeout(r, 500));
    return { error: "Wrong password." };
  }
  await startAdminSession();
  redirect("/admin");
}

export async function logout() {
  await endAdminSession();
  redirect("/admin/login");
}

// --- orders ------------------------------------------------------------------------

export async function saveAdminLines(orderId: string, input: BuilderLine[]): Promise<{ error?: string; lines?: BuilderLine[] }> {
  await requireAdmin();
  const lines: AdminLineInput[] = input.map((l) => ({
    id: l.id && uuid.test(l.id) ? l.id : undefined,
    dancer_id: String(l.dancer_id),
    item_id: String(l.item_id),
    size_id: l.size_id || null,
    color: l.color || null,
    qty: Number(l.qty),
    printed_name: l.printed_name || null,
    embroidery: Boolean(l.embroidery),
    embroidery_text: l.embroidery_text || null,
    unit_price_cents: l.unit_price_cents == null || Number.isNaN(l.unit_price_cents) ? null : Math.max(0, Math.round(Number(l.unit_price_cents))),
    required: Boolean(l.required),
  }));
  if (lines.some((l) => !uuid.test(l.dancer_id) || !uuid.test(l.item_id) || (l.size_id && !uuid.test(l.size_id)))) {
    return { error: "Pick a dancer and item on every line." };
  }
  try {
    await adminSaveLines(orderId, lines);
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/admin/orders/${orderId}`);
  return { lines: (await getLines(orderId)).map(toBuilderLine) };
}

export async function quoteAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const path = `/admin/orders/${id}`;
  await guard(path, () => quoteOrder(id, str(form, "family_note")));
  const sent = await notifyQuoted(id);
  back(
    path,
    sent === "sent"
      ? "Sent to the family for approval."
      : sent === "no_email"
        ? "Marked ready for approval. There's no parent email on file, so add one on the family page, then use Resend for approval."
        : "Marked ready for approval, but email isn't set up, so let the family know.",
  );
}

export async function adminSubmitAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const path = `/admin/orders/${id}`;
  await guard(path, () => adminSubmitOrder(id));
  revalidatePath("/admin", "layout");
  back(path, "Submitted. It's in Needs review and will go out with Send all for approval.");
}

export async function billAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const path = `/admin/orders/${id}`;
  await guard(path, () => billOrder(id));
  const sent = await notifyBilled(id);
  back(
    path,
    sent === "sent"
      ? "Bill sent."
      : sent === "no_email"
        ? "Marked billed. There's no parent email on file, so add one on the family page, then use Resend bill."
        : "Marked billed, but email isn't set up, so send the family the pay link.",
  );
}

/**
 * Catch-up for orders approved before approval sent the bill by itself. Emails
 * go out after the response, one at a time, like Send all for approval.
 */
export async function billApprovedAction(form: FormData) {
  await requireAdmin();
  const windowId = str(form, "window_id");
  if (!uuid.test(windowId)) back("/admin", "Nothing to bill.");
  const ids = await billApprovedOrders(windowId);
  const path = `/admin?w=${windowId}&s=billed`;
  if (ids.length === 0) back(path, "Nothing to bill: no approved orders are waiting.");
  const [{ no_email }] = await db()<{ no_email: number }[]>`
    select count(*)::int as no_email from orders o
    where o.id = any(${ids}::uuid[]) and not exists (select 1 from family_contacts c where c.family_id = o.family_id)`;
  after(async () => {
    for (const [i, id] of ids.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 600));
      await notifyBilled(id);
    }
  });
  revalidatePath("/admin", "layout");
  back(
    path,
    `Billed ${ids.length} approved order${ids.length === 1 ? "" : "s"}.` +
      (emailConfigured() ? "" : " Email isn't set up, so send the families the pay link.") +
      (no_email ? ` ${no_email} with no parent email won't get the email; add one on the family page, then use Resend bill.` : ""),
  );
}

export async function markPaidAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const method = str(form, "method") === "other" ? "other" : str(form, "method") === "paypal_link" ? "paypal_link" : "venmo_manual";
  const result = await markOrderPaid(id, { method, ref: str(form, "ref") || null, actor: "admin" });
  if (!result.ok) back(`/admin/orders/${id}`, result.reason === "already_paid" ? "Nothing changed: already paid." : "Couldn't mark paid: send the bill first.");
  after(() => notifyPaid(id));
  back(`/admin/orders/${id}`, "Marked paid. Receipt sent.");
}

/** From the orders list: mark one row (the "one" button) or every ticked row paid. */
export async function markPaidManyAction(form: FormData) {
  await requireAdmin();
  const path = adminPath(str(form, "back"), "/admin");
  const one = str(form, "one");
  const ids = [...new Set((one ? [one] : form.getAll("id").map(String)).filter((v) => uuid.test(v)))];
  if (ids.length === 0) back(path, "Nothing changed: tick the orders to mark paid first.");
  const m = str(form, "method");
  const method = m === "other" ? "other" : m === "paypal_link" ? "paypal_link" : "venmo_manual";
  const done: string[] = [];
  let already = 0;
  let unbilled = 0;
  for (const id of ids) {
    const result = await markOrderPaid(id, { method, actor: "admin" });
    if (result.ok) done.push(id);
    else if (result.reason === "already_paid") already++;
    else unbilled++;
  }
  after(async () => {
    for (const [i, id] of done.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 600));
      await notifyPaid(id);
    }
  });
  revalidatePath("/admin", "layout");
  const n = done.length;
  back(
    path,
    (n ? `Marked ${n} order${n === 1 ? "" : "s"} paid. ${n === 1 ? "Receipt" : "Receipts"} sent.` : "Nothing changed.") +
      (already ? ` ${already} ${already === 1 ? "was" : "were"} already paid.` : "") +
      (unbilled ? ` ${unbilled} couldn't be marked paid: not billed yet.` : ""),
  );
}

export async function cancelAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  await guard(`/admin/orders/${id}`, () => cancelOrder(id, str(form, "note") || null));
  back(`/admin/orders/${id}`, "Order cancelled.");
}

export async function reopenAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  await reopenOrder(id);
  back(`/admin/orders/${id}`, "Order reopened.");
}

export async function adminNoteAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  await setAdminNote(id, str(form, "admin_note"));
  back(`/admin/orders/${id}`, "Note saved.");
}

/** Only paths inside admin, for forms that say where to come back to. */
function adminPath(v: string, fallback: string) {
  return /^\/admin(\/|\?|$)/.test(v) && !v.includes("//") ? v : fallback;
}

export async function holdAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const hold = str(form, "hold") === "1";
  const path = adminPath(str(form, "back"), `/admin/orders/${id}`);
  await guard(path, () => setOnHold(id, hold));
  revalidatePath("/admin", "layout");
  back(path, hold ? "On hold: Send all for approval will skip this order." : "Hold released.");
}

/**
 * Send every order listed on the "Send all for approval" page, rechecking each:
 * still in the right status, not held, and nothing missing. Emails go out
 * after the response, one at a time, so a big batch stays under the email
 * provider's rate limit.
 */
export async function sendAllForApprovalAction(form: FormData) {
  await requireAdmin();
  const windowId = str(form, "window_id");
  const includeChanges = str(form, "changes") === "1";
  const path = `/admin/orders/send?w=${windowId}${includeChanges ? "&changes=1" : ""}`;
  const ids = [...new Set(form.getAll("order_id").map(String).filter((id) => uuid.test(id)))];
  if (ids.length === 0) back(path, "Nothing to send.");
  const statuses = bulkApprovalStatuses(includeChanges);
  const sent: string[] = [];
  const skipped: string[] = [];
  for (const id of ids) {
    const o = await getOrder(id);
    if (!o || o.window_id !== windowId) continue;
    if (o.on_hold || !statuses.includes(o.status)) {
      skipped.push(`#${o.code} (${o.on_hold ? "on hold" : "status changed"})`);
      continue;
    }
    try {
      await quoteOrder(id, o.family_note);
      sent.push(id);
    } catch (e) {
      if (!(e instanceof OrderError)) throw e;
      skipped.push(`#${o.code} (${e.message.replace(/\.$/, "")})`);
    }
  }
  const [{ no_email }] = await db()<{ no_email: number }[]>`
    select count(*)::int as no_email from orders o
    where o.id = any(${sent}::uuid[]) and not exists (select 1 from family_contacts c where c.family_id = o.family_id)`;
  after(async () => {
    for (const [i, id] of sent.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 600));
      await notifyQuoted(id);
    }
  });
  revalidatePath("/admin", "layout");
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  back(
    sent.length ? `/admin?w=${windowId}&s=quoted` : path,
    (sent.length ? `Sent ${n(sent.length, "order")} for approval.` : "Nothing was sent.") +
      (no_email ? ` ${n(no_email, "family")} with no parent email won't get the email; add one on the family page, then use Resend for approval.` : "") +
      (skipped.length ? ` Skipped ${skipped.length}: ${skipped.slice(0, 5).join(", ")}${skipped.length > 5 ? " …" : ""}.` : ""),
  );
}

export async function startOrderAction(form: FormData) {
  await requireAdmin();
  const windowId = str(form, "window_id");
  const familyId = str(form, "family_id");
  if (!uuid.test(windowId) || !uuid.test(familyId)) back(adminPath(str(form, "back"), "/admin/roster"), "Couldn't start that order: pick a family.");
  const order = await getOrCreateOrder(windowId, familyId);
  redirect(`/admin/orders/${order.id}`);
}

// --- assign ------------------------------------------------------------------------

export async function assignAction(form: FormData) {
  await requireAdmin();
  const windowId = str(form, "window_id");
  const itemId = str(form, "item_id");
  const dancerIds = form.getAll("dancer_id").map(String).filter((d) => uuid.test(d));
  const path = `/admin/assign?w=${windowId}`;
  if (!uuid.test(itemId)) back(path, "Couldn't assign: pick an item.");
  if (dancerIds.length === 0) back(path, "Couldn't assign: pick at least one dancer.");
  const sizeId = str(form, "size_id");
  const { added, skipped } = await guard(path, () =>
    assignItem({ windowId, itemId, dancerIds, sizeId: uuid.test(sizeId) ? sizeId : null, required: str(form, "required") === "1" }),
  );
  revalidatePath("/admin", "layout");
  back(`${path}&item=${itemId}`, `Added to ${added} dancer${added === 1 ? "" : "s"}${skipped ? `; skipped ${skipped} who already had it or whose order is past approval` : ""}.`);
}

// --- catalog -----------------------------------------------------------------------

function windowInput(form: FormData) {
  const status = (["draft", "open", "closed"].includes(str(form, "status")) ? str(form, "status") : "draft") as WindowStatus;
  return { title: str(form, "title"), status, closes_at: /^\d{4}-\d{2}-\d{2}$/.test(str(form, "closes_at")) ? str(form, "closes_at") : null, notes: str(form, "notes") || null };
}

export async function createWindowAction(form: FormData) {
  await requireAdmin();
  const input = windowInput(form);
  if (!input.title) back("/admin/catalog", "Couldn't create: give it a title.");
  const slug = `${input.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36)}`;
  const w = await createWindow({ slug, ...input });
  const from = str(form, "copy_from");
  const n = uuid.test(from) ? await copyItems(from, w.id) : 0;
  back(`/admin/catalog?w=${w.id}`, `Created ${w.title}${n ? ` with ${n} items copied` : ""}.`);
}

export async function updateWindowAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const input = windowInput(form);
  if (!input.title) back(`/admin/catalog?w=${id}`, "Couldn't save: give it a title.");
  await updateWindow(id, input);
  revalidatePath("/", "layout");
  back(`/admin/catalog?w=${id}`, "Saved.");
}

function itemInput(form: FormData): ItemInput {
  const supplier = str(form, "supplier_id");
  return {
    name: str(form, "name"),
    style_code: str(form, "style_code") || null,
    supplier_id: uuid.test(supplier) ? supplier : null,
    supplier_url: str(form, "supplier_url") || null,
    image_url: /^https:\/\//.test(str(form, "image_url")) ? str(form, "image_url") : null,
    colors: str(form, "colors").split(",").map((c) => c.trim()).filter(Boolean),
    price_cents: cents(str(form, "price"), "Price") ?? 0,
    cost_cents: cents(str(form, "cost"), "Cost") ?? 0,
    printed_name: form.get("printed_name") === "on",
    printed_name_fee_cents: cents(str(form, "printed_name_fee"), "Name fee") ?? 0,
    embroidery: form.get("embroidery") === "on",
    embroidery_fee_cents: cents(str(form, "embroidery_fee"), "Embroidery fee") ?? 0,
    sort: Number(str(form, "sort")) || 0,
    active: form.get("active") === "on",
  };
}

export async function saveItemAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const windowId = str(form, "window_id");
  const path = id ? `/admin/catalog/items/${id}` : `/admin/catalog/items/new?w=${windowId}`;
  const input = await guard(path, async () => itemInput(form));
  if (!input.name) back(path, "Couldn't save: the item needs a name.");
  const sizes = { youth: parseSizeList(str(form, "youth_sizes")), adult: parseSizeList(str(form, "adult_sizes")) };
  if (id) {
    await updateItem(id, input);
    await db().begin((sql) => setSizeRun(sql, id, sizes));
    const item = await getItem(id);
    const updates = await guard(path, async () =>
      (item?.sizes ?? []).map((s) => ({
        id: s.id,
        price_cents: cents(str(form, `size_price_${s.id}`), `${s.label} price`),
        cost_cents: cents(str(form, `size_cost_${s.id}`), `${s.label} cost`),
      })),
    );
    await setSizePrices(updates);
    revalidatePath("/", "layout");
    back(path, "Saved.");
  }
  const newId = await createItem(windowId, input, sizes);
  back(`/admin/catalog/items/${newId}`, "Item added.");
}

export async function saveSupplierAction(form: FormData) {
  await requireAdmin();
  const email = str(form, "email");
  if (email && !isEmail(email)) back("/admin/suppliers", "Couldn't save: that email doesn't look right.");
  const name = str(form, "name");
  if (!name) back("/admin/suppliers", "Couldn't save: the supplier needs a name.");
  await upsertSupplier({
    id: uuid.test(str(form, "id")) ? str(form, "id") : undefined,
    name,
    email: email || null,
    submit_method: str(form, "submit_method") === "email" ? "email" : "manual",
    notes: str(form, "notes") || null,
  });
  back(`/admin/suppliers${str(form, "w") ? `?w=${str(form, "w")}` : ""}`, "Supplier saved.");
}

// --- supplier submission ---------------------------------------------------------------

export async function submitSupplierAction(form: FormData) {
  await requireAdmin();
  const windowId = str(form, "window_id");
  const supplierId = str(form, "supplier_id");
  const path = `/admin/suppliers?w=${windowId}&s=${supplierId}`;
  const [win, supplier] = await Promise.all([getWindow(windowId), getSupplier(supplierId)]);
  if (!win || !supplier) back(path, "Couldn't find that supplier.");
  const lines = await pendingSupplierLines(windowId, supplierId);
  const chosen = new Set(form.getAll("line_id").map(String));
  const send = lines.filter((l) => chosen.has(l.id));
  if (send.length === 0) back(path, "Nothing selected to send.");

  if (str(form, "mode") === "email") {
    if (!supplier.email) back(path, `Couldn't send: add an email for ${supplier.name} first.`);
    const msg = supplierOrderEmail(supplier.name, win.title, send, { orgName: config.orgName, siteUrl: config.siteUrl, venmoHandle: config.venmoHandle }, str(form, "note") || null);
    const ok = await sendEmail({
      to: supplier.email,
      replyTo: config.emailReplyTo || config.studioNotifyEmails[0] || undefined,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      attachments: [{ filename: `${config.orgName.replace(/\W+/g, "-")}-${supplier.name.replace(/\W+/g, "-")}-order.csv`, content: msg.csv }],
    });
    if (!ok) back(path, "Couldn't send the email (is email set up?). Nothing was marked as ordered.");
    if (config.studioNotifyEmails.length) await sendEmail({ to: config.studioNotifyEmails, subject: `Copy: ${msg.subject}`, text: msg.text, html: msg.html, attachments: [{ filename: "order.csv", content: msg.csv }] });
  }
  const r = await recordSubmission({ windowId, supplierId, lineIds: send.map((l) => l.id), method: str(form, "mode") === "email" ? "email" : "manual", recipient: str(form, "mode") === "email" ? supplier.email : null });
  revalidatePath("/admin", "layout");
  back(path, str(form, "mode") === "email" ? `Emailed ${r.lines} items to ${supplier.name}.` : `Marked ${r.lines} items as ordered from ${supplier.name}.`);
}

// --- roster ------------------------------------------------------------------------------

export async function importRosterAction(form: FormData) {
  await requireAdmin();
  const file = form.get("file");
  const text = file instanceof File && file.size > 0 ? await file.text() : str(form, "csv");
  const { rows, errors } = parseRosterCsv(text);
  if (rows.length === 0) back("/admin/roster", `Nothing imported. ${errors.slice(0, 3).join(" ")}`);
  const r = await importRoster(rows);
  const skipped = [...errors, ...r.problems];
  back(
    "/admin/roster",
    `Imported: ${r.families} new families, ${r.dancers} new dancers, ${r.updated} updated` +
      (r.linked ? `, ${r.linked} email${r.linked === 1 ? "" : "s"} added to existing families` : "") +
      "." +
      (skipped.length ? ` Skipped ${skipped.length} line${skipped.length === 1 ? "" : "s"}: ${skipped.slice(0, 5).join(". ")}${skipped.length > 5 ? " …" : ""}.` : ""),
  );
}

/** Add a family by hand (not from a CSV or paper form), optionally starting its order. */
export async function addFamilyAction(form: FormData) {
  await requireAdmin();
  const path = adminPath(str(form, "back"), "/admin/roster");
  const emails = str(form, "emails").split(/[\s,;]+/).filter(Boolean).map((e) => e.toLowerCase());
  const bad = emails.find((e) => !isEmail(e));
  if (bad) back(path, `Couldn't add the family: "${bad}" doesn't look like an email.`);
  const dancers = [0, 1, 2, 3].map((i) => ({
    first_name: str(form, `first_name_${i}`),
    last_name: str(form, `last_name_${i}`),
    nickname: str(form, `nickname_${i}`) || null,
    team: str(form, `team_${i}`) || null,
  }));
  if (!dancers.some((d) => d.first_name)) back(path, "Couldn't add the family: enter at least one dancer's first name.");
  let familyId = "";
  try {
    familyId = await createFamily({ name: str(form, "name") || null, emails, dancers });
  } catch (e) {
    back(path, `Couldn't add the family: ${e instanceof Error ? e.message : "error"}.`);
  }
  revalidatePath("/admin", "layout");
  const windowId = str(form, "window_id");
  if (str(form, "start_order") === "1" && uuid.test(windowId)) {
    const order = await getOrCreateOrder(windowId, familyId);
    back(`/admin/orders/${order.id}`, "Family added. Add their items below.");
  }
  back(`/admin/roster/${familyId}`, "Family added.");
}

export async function saveFamilyAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const emails = str(form, "emails").split(/[\s,;]+/).filter(Boolean);
  if (emails.some((e) => !isEmail(e.toLowerCase()))) back(`/admin/roster/${id}`, "Couldn't save: one of those emails doesn't look right.");
  try {
    await updateFamily(id, { name: str(form, "name") || null, emails });
  } catch (e) {
    back(`/admin/roster/${id}`, `Couldn't save: ${e instanceof Error ? e.message : "error"}`);
  }
  back(`/admin/roster/${id}`, "Family saved.");
}

/** Inline email edit on the roster table: returns a message instead of redirecting, so the page keeps its place. */
export async function saveFamilyEmailsAction(familyId: string, _prev: unknown, form: FormData): Promise<{ ok?: string; error?: string }> {
  await requireAdmin();
  const emails = str(form, "emails").split(/[\s,;]+/).filter(Boolean).map((e) => e.toLowerCase());
  const bad = emails.find((e) => !isEmail(e));
  if (bad) return { error: `"${bad}" doesn't look like an email.` };
  try {
    await setFamilyEmails(familyId, emails);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't save." };
  }
  revalidatePath("/admin/roster");
  return { ok: emails.length ? "Saved" : "Emails removed" };
}

export async function addDancerAction(form: FormData) {
  await requireAdmin();
  const familyId = str(form, "family_id");
  if (!str(form, "first_name")) back(`/admin/roster/${familyId}`, "Couldn't add: enter a first name.");
  await addDancer(familyId, { first_name: str(form, "first_name"), last_name: str(form, "last_name"), nickname: str(form, "nickname") || null, team: str(form, "team") || null }, "admin");
  back(`/admin/roster/${familyId}`, "Dancer added.");
}

export async function updateDancerAction(form: FormData) {
  await requireAdmin();
  const familyId = str(form, "family_id");
  if (!str(form, "first_name")) back(`/admin/roster/${familyId}`, "Couldn't save: enter a first name.");
  await updateDancer(str(form, "id"), { first_name: str(form, "first_name"), last_name: str(form, "last_name"), nickname: str(form, "nickname") || null, team: str(form, "team") || null });
  back(`/admin/roster/${familyId}`, "Dancer saved.");
}

// --- paper form import ---------------------------------------------------------------

export async function applyImportAction(importId: string, decision: unknown): Promise<{ error?: string } | undefined> {
  await requireAdmin();
  const parsed = ImportDecision.safeParse(decision);
  if (!parsed.success) return { error: "Something was off with that import. Reload the page and try again." };
  let result;
  try {
    result = await applyImport(importId, parsed.data);
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  if (result.dancers === 0) return { error: `Nothing imported. ${result.skipped.join("; ")}.` };
  revalidatePath("/admin");
  back(`/admin/import/${importId}`, result.summary);
}

/** Take one form out of review without importing it. */
export async function dismissFormAction(importId: string, index: number) {
  await requireAdmin();
  try {
    await dismissForm(importId, index);
  } catch (e) {
    if (e instanceof OrderError) back(`/admin/import/${importId}`, `Couldn't remove it: ${e.message}`);
    throw e;
  }
  back(`/admin/import/${importId}`, "Removed that form. Nothing from it was imported.");
}

/** Bring a removed form back into review. */
export async function restoreFormAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  try {
    await restoreForm(id, Number(str(form, "index")));
  } catch (e) {
    if (e instanceof OrderError) back(`/admin/import/${id}`, `Couldn't put it back: ${e.message}`);
    throw e;
  }
  back(`/admin/import/${id}`, "Put the form back for review.");
}

export async function discardImportAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  const imp = await getImport(id);
  await discardImport(id);
  back(`/admin/import${imp ? `?w=${imp.window_id}` : ""}`, "Upload discarded. The forms still in review weren't imported.");
}
