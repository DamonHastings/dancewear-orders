"use client";

import type { ComponentProps } from "react";

/** Submit button that asks "are you sure?" first. Cancelling stops the form from submitting. */
export function ConfirmButton({ message, ...props }: { message: string } & ComponentProps<"button">) {
  return (
    <button
      type="submit"
      {...props}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    />
  );
}
