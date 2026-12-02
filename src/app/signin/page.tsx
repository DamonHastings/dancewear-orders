import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Page } from "@/components/SiteHeader";
import { StateForm } from "@/components/StateForm";
import { Field, inputClass, Notice } from "@/components/ui";
import { currentFamilyId } from "@/lib/auth";
import { requestSignIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage(props: PageProps<"/signin">) {
  if (await currentFamilyId()) redirect("/");
  const { sent, expired } = await props.searchParams;
  const devLink = process.env.NODE_ENV !== "production" ? (await cookies()).get("dev_signin_link")?.value : undefined;
  return (
    <Page>
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      {typeof sent === "string" ? (
        <div className="mt-4 space-y-4">
          <Notice tone="ok">
            Check your email. We sent a sign-in link to <strong>{sent}</strong>. It works once and expires in 30 minutes.
          </Notice>
          {devLink && (
            <Notice>
              Dev mode, email isn&apos;t set up: <a href={devLink} className="font-semibold underline">open your sign-in link</a>
            </Notice>
          )}
          <p className="text-sm text-muted">
            Nothing yet? Check spam, or <a className="font-medium text-brand underline" href="/signin">try again</a>.
          </p>
        </div>
      ) : (
        <>
          <p className="mt-2 mb-5 text-muted">
            Enter your email and we&apos;ll send you a link. Use the email the studio has for you, so your dancers are already
            listed.
          </p>
          {expired && (
            <div className="mb-4">
              <Notice>That link has expired or was already used. Request a new one below.</Notice>
            </div>
          )}
          <StateForm action={requestSignIn} submitLabel="Email me a sign-in link" pendingLabel="Sending…" buttonClassName="inline-flex h-11 w-full items-center justify-center rounded-md bg-brand px-4 font-medium tracking-wide text-white hover:bg-brand-strong disabled:opacity-50">
            <Field label="Email">
              <input name="email" type="email" required autoFocus autoComplete="email" className={inputClass} />
            </Field>
          </StateForm>
        </>
      )}
    </Page>
  );
}
