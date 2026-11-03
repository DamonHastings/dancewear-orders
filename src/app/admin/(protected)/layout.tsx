import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { logout } from "../actions";

export const metadata: Metadata = { title: "Admin" };

const NAV = [
  ["/admin", "Orders"],
  ["/admin/assign", "Assign"],
  ["/admin/summary", "Summary"],
  ["/admin/suppliers", "Suppliers"],
  ["/admin/catalog", "Catalog"],
  ["/admin/roster", "Roster"],
] as const;

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface print:hidden">
        <nav className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 py-2 text-sm font-medium">
          <Link href="/admin" className="mr-3 font-display text-base font-normal whitespace-nowrap text-accent">Dancewear admin</Link>
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg px-3 py-2 whitespace-nowrap hover:bg-lavender-soft">{label}</Link>
          ))}
          <form action={logout} className="ml-auto">
            <button className="rounded-lg px-3 py-2 whitespace-nowrap text-muted hover:bg-lavender-soft">Log out</button>
          </form>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
