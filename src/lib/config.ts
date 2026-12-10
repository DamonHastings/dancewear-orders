function num(name: string, fallback: number) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && process.env[name] !== "" && process.env[name] !== undefined ? v : fallback;
}

export const config = {
  orgName: process.env.NEXT_PUBLIC_ORG_NAME || "Stambusky Studios",
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3100").replace(/\/$/, ""),
  timeZone: process.env.TIME_ZONE || "America/Los_Angeles",

  adminPassword: process.env.ADMIN_PASSWORD || "",
  sessionSecret: process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "",

  venmoHandle: (process.env.VENMO_HANDLE || "").replace(/^@/, ""),
  paypalEmail: process.env.PAYPAL_EMAIL || "",
  /** Comma list in display order; the first is "preferred". */
  paymentMethods: (process.env.PAYMENT_METHODS || "venmo_manual,paypal_link").split(",").map((s) => s.trim()).filter(Boolean),
  /** Sales tax on the order subtotal, worked out when an order is sent for approval. */
  salesTaxPercent: num("SALES_TAX_PERCENT", 9.25),
  feePercent: num("FEE_PERCENT", 1.9),
  feeFixedCents: num("FEE_FIXED_CENTS", 10),
  paypalFeePercent: num("PAYPAL_FEE_PERCENT", 3.49),
  paypalFeeFixedCents: num("PAYPAL_FEE_FIXED_CENTS", 49),

  resendApiKey: process.env.RESEND_API_KEY || "",
  emailFrom: process.env.EMAIL_FROM || "",
  emailReplyTo: process.env.EMAIL_REPLY_TO || "",
  studioNotifyEmails: (process.env.STUDIO_NOTIFY_EMAIL || "").split(",").map((s) => s.trim()).filter(Boolean),

  turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "",
  turnstileSecret: process.env.TURNSTILE_SECRET_KEY || "",
};
