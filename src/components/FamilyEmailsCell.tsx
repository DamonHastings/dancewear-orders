"use client";

import { useActionState } from "react";
import { cx } from "./ui";

type State = { ok?: string; error?: string } | undefined;

/** Roster table cell: edit a family's parent emails in place. */
export function FamilyEmailsCell({
  familyLabel,
  emails,
  action,
}: {
  familyLabel: string;
  emails: string[];
  action: (state: State, form: FormData) => Promise<State>;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const value = emails.join("\n");
  const empty = emails.length === 0;
  return (
    <form action={formAction} className="min-w-64 space-y-1">
      <div className="flex items-start gap-1.5">
        <textarea
          // Remount after a save so the box shows what's stored.
          key={value}
          name="emails"
          rows={Math.max(1, emails.length)}
          inputMode="email"
          autoComplete="off"
          spellCheck={false}
          defaultValue={value}
          placeholder="Add parent email"
          aria-label={`Parent emails for ${familyLabel}`}
          className={cx(
            "min-h-9 min-w-0 flex-1 resize-y rounded-md bg-surface px-2 py-1.5 text-sm leading-5 ring-1 outline-none focus:ring-2 focus:ring-brand",
            empty ? "ring-warn/60 placeholder:text-warn" : "ring-line",
          )}
        />
        <button
          type="submit"
          disabled={pending}
          className="h-9 shrink-0 rounded-md px-3 text-sm font-medium text-brand ring-1 ring-line hover:bg-brand-soft disabled:opacity-50"
        >
          {pending ? "Saving…" : empty ? "Add" : "Save"}
        </button>
      </div>
      {state?.error && <p className="text-xs font-medium text-danger" role="alert">{state.error}</p>}
      {state?.ok && !pending && <p className="text-xs font-medium text-ok" role="status">{state.ok}</p>}
      {!state && empty && <p className="text-xs text-warn">No email yet: they can&apos;t sign in.</p>}
    </form>
  );
}
