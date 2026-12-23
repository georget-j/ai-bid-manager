"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface PageTab {
  href: string;
  label: string;
}

export const FIND_WORK_TABS: PageTab[] = [
  { href: "/opportunities", label: "All open jobs" },
  { href: "/my-opportunities", label: "Best for you" },
  { href: "/local-buyers", label: "Buyers" },
];

export const BUSINESS_TABS: PageTab[] = [
  { href: "/profile", label: "Details" },
  { href: "/documents", label: "Documents" },
];

/** Links between the pages that share one menu item. */
export function PageTabs({ tabs }: { tabs: PageTab[] }) {
  const path = usePathname();
  return (
    <nav className="page-tabs">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={path === tab.href ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
