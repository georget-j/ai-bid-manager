"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_MAIN, isItemActive } from "@/components/nav-items";

/** The four pages a roofer opens most. The rest of the menu is behind More. */
const TABS = NAV_MAIN.slice(0, 4);

/** The menu on phones: always in view, within reach of a thumb. */
export function PhoneTabBar() {
  const path = usePathname();
  const onTab = TABS.some((item) => isItemActive(path, item));
  return (
    <nav className="phone-tabs" aria-label="Main menu">
      {TABS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isItemActive(path, item) ? "page" : undefined}
        >
          {item.icon}
          {item.label}
        </Link>
      ))}
      <button
        className={onTab ? undefined : "active"}
        onClick={() => window.dispatchEvent(new Event("toggle-sidebar"))}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <path d="M2 4h12M2 8h12M2 12h12" />
        </svg>
        More
      </button>
    </nav>
  );
}
