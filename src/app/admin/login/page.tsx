import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { config } from "@/lib/config";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Admin login" };

export default async function LoginPage() {
  if (await isAdmin()) redirect("/admin");
  return (
    <main className="flex flex-1 items-center justify-center bg-canvas px-4 py-16">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-8 shadow-card ring-1 ring-line">
        <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-bright to-accent text-base font-bold text-white" aria-hidden>
          {config.orgName[0]}
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">Dancewear admin</h1>
        <p className="mt-1 mb-6 text-sm text-muted">{config.orgName}</p>
        {!config.adminPassword ? <p className="text-muted">Set ADMIN_PASSWORD and SESSION_SECRET to enable the admin.</p> : <LoginForm />}
      </div>
    </main>
  );
}
