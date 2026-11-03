import "server-only";
import { config } from "../config";

export type PaymentMethod = "venmo_manual" | "paypal_link";

export type PaymentOption = {
  method: PaymentMethod;
  label: string;
  description: string;
  fee: { percent: number; fixedCents: number };
};

const all: Record<PaymentMethod, PaymentOption & { enabled: () => boolean }> = {
  venmo_manual: {
    method: "venmo_manual",
    label: "Venmo",
    description: "Send the total in the Venmo app. We confirm it by hand, usually within a day.",
    fee: { percent: config.feePercent, fixedCents: config.feeFixedCents },
    enabled: () => Boolean(config.venmoHandle),
  },
  paypal_link: {
    method: "paypal_link",
    label: "PayPal or card",
    description: "Pay on PayPal with your PayPal balance, bank, or a card. Usually confirmed within a minute.",
    fee: { percent: config.paypalFeePercent, fixedCents: config.paypalFeeFixedCents },
    enabled: () => Boolean(config.paypalEmail),
  },
};

/** Configured methods in PAYMENT_METHODS order; the first is preferred. */
export function paymentOptions(): PaymentOption[] {
  return config.paymentMethods.flatMap((m) => {
    const p = all[m as PaymentMethod];
    return p && p.enabled() ? [{ method: p.method, label: p.label, description: p.description, fee: p.fee }] : [];
  });
}
