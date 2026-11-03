"use client";

import { useActionState, type ReactNode } from "react";
import { Notice } from "./ui";

type State = { error?: string; ok?: string } | undefined;

/** A form bound to a server action that returns {error} or {ok}; shows the message under the fields. */
export function StateForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Saving…",
  className,
  buttonClassName,
}: {
  action: (state: State, form: FormData) => Promise<State>;
  children: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  className?: string;
  buttonClassName?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className ?? "space-y-3"}>
      {children}
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      {state?.ok && <Notice tone="ok">{state.ok}</Notice>}
      <button
        type="submit"
        disabled={pending}
        className={
          buttonClassName ??
          "inline-flex h-11 items-center justify-center rounded-md bg-brand px-4 font-medium tracking-wide text-white hover:bg-brand-strong disabled:opacity-50"
        }
      >
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
