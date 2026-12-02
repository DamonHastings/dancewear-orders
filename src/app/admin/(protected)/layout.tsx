import { ExternalLink, LogOut } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MobileNav, SidebarNav, TopBarTitle, type NavCounts } from "@/components/AdminNav";
import { requireAdmin } from "@/lib/auth";
import { getOpenWindow, listWindows } from "@/lib/catalog";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { logout } from "../actions";

export const metadata: Metadata = { title: "Admin" };

/** Orders the studio has to act on next. */
const ATTENTION = ["submitted", "changes_requested", "approved", "paid"];

async function shellData() {
  const win = (await getOpenWindow()) ?? (await listWindows())[0] ?? null;
  const sql = db();
  const [[counts], [season]] = await Promise.all([
    sql<NavCounts[]>`
      select
        (select count(*)::int from orders where window_id = ${win?.id ?? null} and status = any(${ATTENTION}::text[])) as attention,
        (select count(*)::int from form_imports where status = 'review') as imports,
        (select count(*)::int from items where window_id = ${win?.id ?? null}) as items,
        (select count(*)::int from families) as families`,
    sql<{ ordered: number; families: number }[]>`
      select
        (select count(*)::int from orders where window_id = ${win?.id ?? null} and status not in ('draft', 'cancelled')) as ordered,
        (select count(*)::int from families) as families`,
  ]);
  return { win, counts, season };
}

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  const { win, counts, season } = await shellData();
  const pct = season.families ? Math.round((season.ordered / season.families) * 100) : 0;

  return (
    <div className="flex min-h-screen flex-1 bg-canvas">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-sidebar lg:flex print:hidden">
        <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
          <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand-bright to-accent text-xs font-bold text-white" aria-hidden>
            {config.orgName[0]}
          </span>
          <div className="min-w-0 leading-tight">
            <Link href="/admin" className="block truncate text-sm font-semibold">{config.orgName}</Link>
            <span className="block text-xs text-muted">Dancewear admin</span>
          </div>
        </div>

        <div className="scroll-thin flex-1 overflow-y-auto px-3 py-4">
          <SidebarNav counts={counts} />
        </div>

        <div className="space-y-3 p-3">
          {win && (
            <Link href={`/admin/catalog?w=${win.id}`} className="block rounded-xl bg-surface p-3 shadow-card ring-1 ring-line hover:ring-line-strong">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium text-ink">{win.title}</span>
                <span className={win.status === "open" ? "text-ok" : "text-muted"}>{win.status === "open" ? "Open" : win.status}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]" role="progressbar" aria-label="Families who have ordered" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-2 text-xs text-muted">
                {season.ordered} of {season.families} families ordered
                {win.closes_at && ` · closes ${new Date(`${win.closes_at}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
              </div>
            </Link>
          )}
          <div className="flex items-center gap-2.5 border-t border-line px-1 pt-3">
            <span className="flex size-8 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white" aria-hidden>SA</span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-sm font-medium">Studio admin</div>
              <div className="truncate text-xs text-muted">{config.orgName}</div>
            </div>
            <form action={logout}>
              <button className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink" aria-label="Log out" title="Log out">
                <LogOut className="size-4" aria-hidden />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur print:hidden">
          <div className="flex h-14 items-center gap-3 px-4 lg:px-8">
            <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand-bright to-accent text-xs font-bold text-white lg:hidden" aria-hidden>
              {config.orgName[0]}
            </span>
            <TopBarTitle />
            <div className="ml-auto flex items-center gap-1">
              <a href="/" target="_blank" rel="noopener" className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted ring-1 ring-line hover:bg-hover hover:text-ink">
                <ExternalLink className="size-3.5" aria-hidden />
                <span className="hidden sm:inline">Family site</span>
              </a>
              <form action={logout} className="lg:hidden">
                <button className="flex size-8 items-center justify-center rounded-lg text-muted ring-1 ring-line hover:bg-hover" aria-label="Log out">
                  <LogOut className="size-4" aria-hidden />
                </button>
              </form>
            </div>
          </div>
          <MobileNav counts={counts} />
        </header>
        <main className="w-full flex-1 px-4 py-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
