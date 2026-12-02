"use client";

import { BarChart3, ClipboardList, FileUp, ListChecks, Shirt, Truck, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CountPill, cx } from "./ui";

export type NavCounts = { attention: number; imports: number; items: number; families: number };

type Item = { href: string; label: string; icon: LucideIcon; count?: keyof NavCounts; alert?: boolean };

export const NAV_GROUPS: { label?: string; items: Item[] }[] = [
  {
    items: [
      { href: "/admin", label: "Orders", icon: ClipboardList, count: "attention", alert: true },
      { href: "/admin/import", label: "Import", icon: FileUp, count: "imports", alert: true },
    ],
  },
  {
    label: "Setup",
    items: [
      { href: "/admin/catalog", label: "Catalog", icon: Shirt, count: "items" },
      { href: "/admin/roster", label: "Roster", icon: Users, count: "families" },
      { href: "/admin/assign", label: "Assign", icon: ListChecks },
    ],
  },
  {
    label: "Fulfillment",
    items: [
      { href: "/admin/summary", label: "Summary", icon: BarChart3 },
      { href: "/admin/suppliers", label: "Suppliers", icon: Truck },
    ],
  },
];

export function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" || pathname.startsWith("/admin/orders") : pathname.startsWith(href);
}

/** The page name for the top bar, from the current path. */
export function useCurrentNav(): Item | undefined {
  const pathname = usePathname();
  return NAV_GROUPS.flatMap((g) => g.items).find((i) => isActive(pathname, i.href));
}

/** Left sidebar navigation. Counts are hidden from screen readers' link names on purpose (they'd read "Orders 4"). */
export function SidebarNav({ counts }: { counts: NavCounts }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="space-y-5">
      {NAV_GROUPS.map((g, gi) => (
        <div key={gi}>
          {g.label && <div className="mb-1 px-3 text-[11px] font-medium tracking-wider text-subtle uppercase">{g.label}</div>}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = isActive(pathname, item.href);
              const n = item.count ? counts[item.count] : 0;
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                      active ? "bg-surface font-medium text-ink shadow-card ring-1 ring-line" : "text-ink/80 hover:bg-hover hover:text-ink",
                    )}
                  >
                    <Icon className={cx("size-4 shrink-0", active ? "text-ink" : "text-muted")} aria-hidden />
                    <span className="flex-1">{item.label}</span>
                    {n > 0 && (
                      <span aria-hidden>
                        {item.alert ? <CountPill tone="alert">{n}</CountPill> : <span className="text-xs text-subtle tabular-nums">{n.toLocaleString()}</span>}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Small screens: the same sections as a scrolling row of links. */
export function MobileNav({ counts }: { counts: NavCounts }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="scroll-thin flex gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-2 lg:hidden print:hidden">
      {NAV_GROUPS.flatMap((g) => g.items).map((item) => {
        const active = isActive(pathname, item.href);
        const n = item.alert && item.count ? counts[item.count] : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx("flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm", active ? "bg-ink text-white" : "text-muted hover:bg-hover")}
          >
            {item.label}
            {n > 0 && <span aria-hidden className={cx("rounded px-1 text-[11px] font-semibold", active ? "bg-white/20" : "bg-danger text-white")}>{n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function TopBarTitle() {
  const item = useCurrentNav();
  if (!item) return <span className="text-sm font-medium">Admin</span>;
  const Icon = item.icon;
  return (
    <span className="flex items-center gap-2 text-sm font-medium">
      <Icon className="size-4 text-muted" aria-hidden />
      {item.label}
    </span>
  );
}
