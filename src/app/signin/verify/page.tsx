import type { Metadata } from "next";
import { Page } from "@/components/SiteHeader";
import { Button } from "@/components/ui";
import { verifySignIn } from "../../actions";

export const metadata: Metadata = { title: "Sign in" };

// The link opens this page and the button signs in. Email link scanners only
// GET pages, so they can't use up the one-time token.
export default async function VerifyPage(props: PageProps<"/signin/verify">) {
  const { token } = await props.searchParams;
  return (
    <Page>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-2 mb-6 text-muted">Tap the button to finish signing in.</p>
      <form action={verifySignIn}>
        <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
        <Button type="submit" size="lg" className="w-full">Continue to my order</Button>
      </form>
    </Page>
  );
}
