import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { config } from "@/lib/config";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Admin login" };

export default async function LoginPage() {
  if (await isAdmin()) redirect("/admin");
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <p className="font-display text-lg font-light tracking-wide text-accent">{config.orgName}</p>
        <h1 className="mt-1 mb-6 font-display text-3xl font-light">Dancewear admin</h1>
        {!config.adminPassword ? <p className="text-muted">Set ADMIN_PASSWORD and SESSION_SECRET to enable the admin.</p> : <LoginForm />}
      </div>
    </main>
  );
}
