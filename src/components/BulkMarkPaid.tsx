"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { markPaidManyAction } from "@/app/admin/actions";
import { buttonClass, inputClass } from "@/components/ui";
import { formatUsd } from "@/lib/pricing";

const METHODS = { venmo_manual: "Venmo", paypal_link: "PayPal", other: "Cash / check / other" } as const;

function selected(formId: string) {
  return [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${formId}"][name=id]`)];
}

function methodLabel(form: HTMLFormElement | null) {
  const v = (form?.elements.namedItem("method") as HTMLSelectElement | null)?.value as keyof typeof METHODS | undefined;
  return METHODS[v ?? "venmo_manual"] ?? "Venmo";
}

/**
 * The form behind the orders list's "Mark paid" controls. Row checkboxes and row buttons join it
 * through their `form` attribute, so the table can stay a server component.
 */
export function BulkMarkPaidBar({ formId, back }: { formId: string; back: string }) {
  const [picked, setPicked] = useState({ count: 0, cents: 0 });

  useEffect(() => {
    const recount = () => {
      const boxes = selected(formId).filter((b) => b.checked);
      setPicked({ count: boxes.length, cents: boxes.reduce((s, b) => s + Number(b.dataset.cents ?? 0), 0) });
    };
    recount();
    document.addEventListener("change", recount);
    return () => document.removeEventListener("change", recount);
  }, [formId]);

  return (
    <form
      id={formId}
      action={markPaidManyAction}
      className="flex flex-wrap items-center gap-3 border-b border-line bg-[#fafafb] px-4 py-3 text-sm"
    >
      <input type="hidden" name="back" value={back} />
      <span className="text-muted">
        {picked.count ? `${picked.count} selected · ${formatUsd(picked.cents)}` : "Tick billed orders to mark several paid at once."}
      </span>
      <label className="ml-auto flex items-center gap-2 whitespace-nowrap text-muted">
        Paid by
        <select name="method" defaultValue="venmo_manual" className={`${inputClass} !h-8 w-auto`} aria-label="Paid by">
          {Object.entries(METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <button
        type="submit"
        disabled={picked.count === 0}
        className={buttonClass({ size: "sm" })}
        onClick={(e) => {
          const msg = `Mark ${picked.count} ${picked.count === 1 ? "order" : "orders"} (${formatUsd(picked.cents)}) as paid by ${methodLabel(e.currentTarget.form)}? Each family gets a receipt.`;
          if (!window.confirm(msg)) e.preventDefault();
        }}
      >
        <CircleCheck aria-hidden />Mark selected paid
      </button>
    </form>
  );
}

/** Header checkbox: ticks or clears every row checkbox that belongs to the form. */
export function SelectAllPaid({ formId }: { formId: string }) {
  const [state, setState] = useState<"none" | "some" | "all">("none");

  useEffect(() => {
    const sync = () => {
      const boxes = selected(formId);
      const n = boxes.filter((b) => b.checked).length;
      setState(n === 0 ? "none" : n === boxes.length ? "all" : "some");
    };
    sync();
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
  }, [formId]);

  return (
    <input
      type="checkbox"
      className="size-4 accent-brand"
      aria-label="Select all billed orders"
      checked={state === "all"}
      ref={(el) => { if (el) el.indeterminate = state === "some"; }}
      onChange={(e) => {
        for (const b of selected(formId)) b.checked = e.target.checked;
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}

/** One-click "Mark paid" for a single row, using the method chosen in the bar. */
export function MarkOnePaidButton({ formId, id, code, cents }: { formId: string; id: string; code: string; cents: number }) {
  return (
    <button
      type="submit"
      form={formId}
      name="one"
      value={id}
      className={buttonClass({ variant: "secondary", size: "sm" })}
      onClick={(e) => {
        if (!window.confirm(`Mark #${code} (${formatUsd(cents)}) as paid by ${methodLabel(e.currentTarget.form)}? The family gets a receipt.`)) e.preventDefault();
      }}
    >
      Mark paid
    </button>
  );
}
