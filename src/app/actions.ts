"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createLoginToken, endFamilySession, redeemLoginToken, requireFamily, startFamilySession } from "@/lib/auth";
import { getOpenWindow } from "@/lib/catalog";
import { emailConfigured } from "@/lib/email";
import { notifyApproved, notifyChangesRequested, notifySubmitted, sendSignInLink } from "@/lib/notify";
import {
  approveOrder,
  getLines,
  getOrCreateOrder,
  getOrderForFamily,
  OrderError,
  requestChanges,
  saveFamilyLines,
  submitOrder,
  type LineInput,
} from "@/lib/orders";
import { toBuilderLine, type BuilderLine } from "@/lib/builder";
import { ipHash, rateLimit } from "@/lib/request";
import { addDancer, getFamily, updateFamily } from "@/lib/roster";
import { isEmail, normalizeEmail } from "@/lib/text";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export type FormState = { error?: string; ok?: string } | undefined;

// --- sign in -------------------------------------------------------------------

export async function requestSignIn(_: FormState, form: FormData): Promise<FormState> {
  const email = normalizeEmail(str(form, "email"));
  if (!isEmail(email)) return { error: "Enter a valid email address." };
  const ip = ipHash(await headers()) ?? "unknown";
  if (!(await rateLimit(`signin-ip:${ip}`, 10, 600)) || !(await rateLimit(`signin-email:${email}`, 3, 600))) {
    return { error: "Too many sign-in emails. Wait a few minutes and try again." };
  }
  const token = await createLoginToken(email);
  after(() => sendSignInLink(email, token));
  if (!emailConfigured() && process.env.NODE_ENV !== "production") {
    // Local dev without email: hand the link to the "check your email" page.
    (await cookies()).set("dev_signin_link", `/signin/verify?token=${encodeURIComponent(token)}`, { httpOnly: true, sameSite: "lax", path: "/signin", maxAge: 600 });
  }
  redirect(`/signin?sent=${encodeURIComponent(email)}`);
}

export async function verifySignIn(form: FormData) {
  const familyId = await redeemLoginToken(str(form, "token"));
  if (!familyId) redirect("/signin?expired=1");
  await startFamilySession(familyId);
  redirect("/");
}

export async function signOut() {
  await endFamilySession();
  redirect("/");
}

// --- family & dancers --------------------------------------------------------------

export async function addMyDancer(_: FormState, form: FormData): Promise<FormState> {
  const familyId = await requireFamily();
  const first = str(form, "first_name");
  if (!first) return { error: "Enter your dancer's first name." };
  await addDancer(familyId, { first_name: first, last_name: str(form, "last_name"), nickname: str(form, "nickname") || null, team: null }, "family");
  revalidatePath("/", "layout");
  return { ok: `Added ${first}.` };
}

export async function addMyEmail(_: FormState, form: FormData): Promise<FormState> {
  const familyId = await requireFamily();
  const email = normalizeEmail(str(form, "email"));
  if (!isEmail(email)) return { error: "Enter a valid email address." };
  const family = await getFamily(familyId);
  if (!family) return { error: "Please sign in again." };
  try {
    await updateFamily(familyId, { name: family.name, emails: [...family.contacts.map((c) => c.email), email] });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't add that email." };
  }
  revalidatePath("/");
  return { ok: `${email} can now sign in and gets order emails too.` };
}

// --- order -------------------------------------------------------------------------

async function myOrder(familyId: string) {
  const win = await getOpenWindow();
  if (!win) throw new OrderError("Ordering is closed right now.");
  return getOrCreateOrder(win.id, familyId);
}

/** Save the builder's lines; optionally submit. Returns an error message or redirects. */
export async function saveOrder(input: { lines: LineInput[]; submit: boolean }): Promise<{ error?: string; lines?: BuilderLine[] }> {
  const familyId = await requireFamily();
  let orderId: string;
  try {
    const order = await myOrder(familyId);
    orderId = order.id;
    const lines = input.lines.map((l) => ({
      id: l.id || undefined,
      dancer_id: String(l.dancer_id),
      item_id: String(l.item_id),
      size_id: l.size_id || null,
      color: l.color || null,
      qty: Number(l.qty),
      printed_name: l.printed_name || null,
      embroidery: Boolean(l.embroidery),
      embroidery_text: l.embroidery_text || null,
    }));
    const uuid = /^[0-9a-f-]{36}$/i;
    if (lines.some((l) => !uuid.test(l.dancer_id) || !uuid.test(l.item_id) || (l.size_id && !uuid.test(l.size_id)) || (l.id && !uuid.test(l.id)))) {
      return { error: "Something was off with that order. Reload the page and try again." };
    }
    await saveFamilyLines(order.id, familyId, lines);
    if (input.submit) {
      await submitOrder(order.id, familyId);
      after(() => notifySubmitted(order.id));
    }
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  if (input.submit) redirect("/order/review?submitted=1");
  return { lines: (await getLines(orderId)).map(toBuilderLine) };
}

export async function approveMyOrder(_: FormState, form: FormData): Promise<FormState> {
  const familyId = await requireFamily();
  const win = await getOpenWindow();
  const order = win && (await getOrderForFamily(win.id, familyId));
  if (!order || order.id !== str(form, "order_id")) return { error: "This order changed. Reload the page." };
  try {
    await approveOrder(order.id, familyId, str(form, "name"));
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  after(() => notifyApproved(order.id));
  revalidatePath("/", "layout");
  redirect("/order/review?approved=1");
}

export async function requestMyChanges(_: FormState, form: FormData): Promise<FormState> {
  const familyId = await requireFamily();
  const win = await getOpenWindow();
  const order = win && (await getOrderForFamily(win.id, familyId));
  if (!order || order.id !== str(form, "order_id")) return { error: "This order changed. Reload the page." };
  const message = str(form, "message");
  if (!message) return { error: "Tell the studio what to change." };
  try {
    await requestChanges(order.id, familyId, message);
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    throw e;
  }
  after(() => notifyChangesRequested(order.id, message));
  revalidatePath("/", "layout");
  redirect("/order/review?changes=1");
}
