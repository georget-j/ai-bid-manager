// The site's navigation, shared by the sidebar, the topbar and the
// "Everything else" page. No "use client" here, so server pages can read it.

import type { ReactNode } from "react";

export type NavItem = {
  href: string;
  label: string;
  /** Highlight only on an exact path match (used for "/"). */
  exact?: boolean;
  /** Pages reached from this one. They highlight it too. */
  also?: string[];
  /** Only visible to platform operators (server gates still enforce). */
  operatorOnly?: boolean;
  /** Only visible to org owners/admins (server gates still enforce). */
  ownerAdmin?: boolean;
  icon: ReactNode;
  /** What the page is for, shown on the "Everything else" page. */
  about?: string;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

const ICONS = {
  home: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="1" y="1" width="6" height="6" rx="1" />
      <rect x="9" y="1" width="6" height="6" rx="1" />
      <rect x="1" y="9" width="6" height="6" rx="1" />
      <rect x="9" y="9" width="6" height="6" rx="1" />
    </svg>
  ),
  search: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.2 3.2l1.4 1.4M11.4 11.4l1.4 1.4M3.2 12.8l1.4-1.4M11.4 4.6l1.4-1.4" />
    </svg>
  ),
  star: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 2l1.8 3.6L14 6.5l-3 2.9.7 4.1L8 11.4l-3.7 2.1.7-4.1-3-2.9 4.2-.9z" />
    </svg>
  ),
  building: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 14V7l6-5 6 5v7H2z" />
      <path d="M6 14v-4h4v4" />
    </svg>
  ),
  pound: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 4.5v7M6 6.5h3a1.3 1.3 0 0 1 0 2.6H7a1.3 1.3 0 0 0 0 2.6h3" />
    </svg>
  ),
  applications: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
      <path d="M5 6h6M5 8.5h6M5 11h3.5" />
    </svg>
  ),
  pin: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 1.5a4.5 4.5 0 0 1 4.5 4.5c0 3.4-4.5 8.5-4.5 8.5S3.5 9.4 3.5 6A4.5 4.5 0 0 1 8 1.5z" />
      <circle cx="8" cy="6" r="1.8" />
    </svg>
  ),
  rosette: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 1.5l2 4.3 4.5.5-3.4 3 1 4.7L8 11.7 3.9 14l1-4.7-3.4-3L6 5.8z" />
    </svg>
  ),
  ask: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z" />
      <path d="M8 7v1.5" />
      <circle cx="8" cy="11" r=".5" fill="currentColor" />
      <path d="M6.5 5.5a1.5 1.5 0 0 1 3 0c0 1-1.5 1.5-1.5 2.5" />
    </svg>
  ),
  file: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 2h7l3 3v9H3V2z" />
      <path d="M10 2v3h3" />
      <path d="M6 7h4M6 10h4" />
    </svg>
  ),
  clipboard: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="2.5" width="10" height="12" rx="1" />
      <path d="M6 2v1.5h4V2" />
      <path d="M5.5 7.5h5M5.5 10.5h3" />
    </svg>
  ),
  queue: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 4h12M2 8h8M2 12h5" />
    </svg>
  ),
  bell: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 1a5 5 0 0 1 5 5c0 4 1.5 5 1.5 5h-13S3 10 3 6a5 5 0 0 1 5-5z" />
      <path d="M6.5 13a1.5 1.5 0 0 0 3 0" />
    </svg>
  ),
  checklist: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 4l1 1 2-2" />
      <path d="M2.5 9l1 1 2-2" />
      <path d="M8 4h5.5M8 9h5.5M8 13h3.5" />
    </svg>
  ),
  clock: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 4.5V8l2.5 2.5" />
    </svg>
  ),
  person: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="8" cy="5" r="2.5" />
      <path d="M2 14c0-3.3 2.7-6 6-6s6 2.7 6 6" />
    </svg>
  ),
  people: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="5.5" cy="5.5" r="2.2" />
      <circle cx="11" cy="6" r="1.8" />
      <path d="M1.5 13.5c0-2.6 1.6-4 4-4s4 1.4 4 4" />
      <path d="M10 13.5c0-2 1-3.2 2.5-3.2" />
    </svg>
  ),
  nodes: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="3" cy="8" r="1.5" />
      <circle cx="13" cy="4" r="1.5" />
      <circle cx="13" cy="12" r="1.5" />
      <path d="M4.5 8h4M7 4.5l2.5-1M7 11.5l2.5 1" strokeWidth="1.2" />
    </svg>
  ),
  gear: (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="8" cy="8" r="2.5" />
      <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.2 3.2l1.4 1.4M11.4 11.4l1.4 1.4M3.2 12.8l1.4-1.4M11.4 4.6l1.4-1.4" />
    </svg>
  ),
} as const;

export const NAV_HOME: NavItem = {
  href: "/",
  label: "Home",
  exact: true,
  icon: ICONS.home,
};

/**
 * The main site: finding and answering roofing tenders. Keep this short. A new
 * page for roofers goes inside one of these, as a tab or a link, and in `also`.
 */
export const NAV_MAIN: NavItem[] = [
  NAV_HOME,
  {
    href: "/opportunities",
    label: "Find work",
    also: ["/my-opportunities", "/local-buyers", "/more-portals"],
    icon: ICONS.search,
  },
  {
    href: "/pipeline",
    label: "My bids",
    also: ["/responses"],
    icon: ICONS.clipboard,
  },
  {
    href: "/profile",
    label: "My business",
    also: ["/documents"],
    icon: ICONS.person,
  },
  {
    href: "/supplier-lists",
    label: "Supplier lists",
    icon: ICONS.checklist,
  },
];

/** At the foot of the sidebar, out of the way of the work. */
export const NAV_PLAN: NavItem = {
  href: "/billing",
  label: "Your plan",
  icon: ICONS.pound,
};

export const NAV_EXTRA: NavItem = {
  href: "/everything-else",
  label: "Everything else",
  icon: ICONS.queue,
};

/**
 * Everything that isn't about roofing tenders. Listed on /everything-else, and
 * in the sidebar only while someone is on one of them.
 */
export const NAV_EXTRA_GROUPS: NavGroup[] = [
  {
    label: "Other tenders",
    items: [
      {
        href: "/all-tenders",
        label: "All tenders",
        icon: ICONS.search,
        about: "Every trade and sector, with the full set of filters.",
      },
      {
        href: "/buyers",
        label: "Buyers",
        icon: ICONS.building,
        about: "Who is buying, and what they have bought before.",
      },
      {
        href: "/alerts",
        label: "Saved searches",
        icon: ICONS.bell,
        about: "Rules that watch for new tenders and grants in any trade.",
      },
    ],
  },
  {
    label: "Grants",
    items: [
      {
        href: "/grants",
        label: "Find grants",
        icon: ICONS.pound,
        about: "Open UK grant funding.",
      },
      {
        href: "/my-grants",
        label: "Grants matched to you",
        icon: ICONS.star,
        about: "Grants that fit your profile, with reasons.",
      },
      {
        href: "/my-applications",
        label: "My applications",
        icon: ICONS.applications,
        about: "Grant applications you have started.",
      },
      {
        href: "/funders",
        label: "Funders",
        icon: ICONS.building,
        about: "Who gives grants, and how much.",
      },
    ],
  },
  {
    label: "Investors",
    items: [
      {
        href: "/investor-events",
        label: "Investor events",
        icon: ICONS.pin,
        about: "UK pitch days and investor meetups, on a map.",
      },
      {
        href: "/programmes",
        label: "Programmes",
        icon: ICONS.rosette,
        about: "Accelerators and support programmes.",
      },
    ],
  },
  {
    label: "Bid team tools",
    items: [
      {
        href: "/ask",
        label: "Ask",
        icon: ICONS.ask,
        about: "Ask a question and get an answer from your documents.",
      },
      {
        href: "/review",
        label: "Review queue",
        icon: ICONS.queue,
        about: "Answers waiting for someone to check them.",
      },
      {
        href: "/compliance",
        label: "Compliance",
        icon: ICONS.checklist,
        about: "Track each requirement of a tender.",
      },
      {
        href: "/history",
        label: "History",
        icon: ICONS.clock,
        about: "Questions you have asked before.",
      },
      {
        href: "/clients",
        label: "Clients",
        icon: ICONS.people,
        about: "Bid on behalf of other businesses.",
      },
      {
        href: "/team",
        label: "Team",
        ownerAdmin: true,
        icon: ICONS.people,
        about: "Invite people and set what they can do.",
      },
    ],
  },
];

/** Public pages about the wider platform, linked from /everything-else. */
export const EXTRA_PUBLIC_PAGES = [
  { href: "/platform", label: "How the full platform works" },
  { href: "/services", label: "Services" },
  { href: "/industries", label: "Industries" },
  { href: "/resources", label: "Bidding guides" },
];

export const NAV_OPERATOR: NavItem[] = [
  { href: "/sources", label: "Sources", operatorOnly: true, icon: ICONS.nodes },
  { href: "/admin", label: "Admin", operatorOnly: true, icon: ICONS.gear },
  {
    href: "/posted-jobs",
    label: "Jobs to check",
    operatorOnly: true,
    icon: ICONS.checklist,
  },
];

/** A page only whoever runs the site can open. */
export const isOperatorPath = (path: string) =>
  NAV_OPERATOR.some((item) => isNavActive(path, item.href));

/** Pure active-state check so nested routes (e.g. /grants/123) highlight their parent item. */
export function isNavActive(path: string, href: string, exact = false) {
  if (exact) return path === href;
  return path === href || path.startsWith(href + "/");
}

/** Should this menu item be highlighted on this page? */
export function isItemActive(path: string, item: NavItem): boolean {
  return (
    isNavActive(path, item.href, item.exact) ||
    (item.also ?? []).some((href) => isNavActive(path, href))
  );
}

/** Is this page part of "Everything else" rather than the roofing site? */
export function isExtraPath(path: string): boolean {
  return [NAV_EXTRA, ...NAV_EXTRA_GROUPS.flatMap((g) => g.items)].some((i) =>
    isNavActive(path, i.href),
  );
}
