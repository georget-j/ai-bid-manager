"use client";

import { Logo } from "@/components/Logo";
import { PRODUCT_NAME } from "@/lib/product";
import { useEffect } from "react";
import { send } from "@/lib/send";
import { dropAllUnsaved } from "@/lib/unsaved-answers";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { NAV_EXTRA, isExtraPath } from "@/components/nav-items";

// Breadcrumb labels by route. Keys may contain dynamic segments
// (e.g. "/opportunities/[id]/gaps") which match any value in that position.
// The most specific (longest) matching key wins, so
// "/opportunities/[id]/gaps" beats "/opportunities".
export const CRUMB_MAP: Record<string, string> = {
  "/": "Home",
  // The roofing site
  "/opportunities/[id]/gaps": "Evidence gaps",
  "/opportunities": "Find work",
  "/my-opportunities": "Best for you",
  "/pipeline": "My bids",
  "/pipeline/add": "Add a job",
  "/responses": "Answer a buyer's form",
  "/documents": "My documents",
  "/profile": "My business",
  "/supplier-lists": "Supplier lists",
  "/local-buyers": "Coming up and buyers",
  "/more-portals": "Other sites",
  "/billing": "Your plan",
  "/account": "Your account",
  "/login": "Sign in",
  "/email-alerts": "Job emails",
  // Everything else
  "/everything-else": "Everything else",
  "/all-tenders": "All tenders",
  "/buyers": "Buyers",
  "/alerts": "Saved searches",
  "/grants": "Find grants",
  "/my-grants": "Grants matched to you",
  "/my-applications": "My applications",
  "/funders": "Funders",
  "/investor-events/organizers": "Event organiser",
  "/investor-events": "Investor events",
  "/programmes": "Programmes",
  "/ask": "Ask",
  "/review": "Review queue",
  "/compliance": "Compliance",
  "/history": "History",
  "/team": "Team",
  // Answer builder (legacy path — URL doesn't change, label does)
  "/rfp/drafts": "Application",
  // Agency workspace
  "/clients/[id]/evidence": "Evidence vault",
  "/clients": "Clients",
  // Operator
  "/sources": "Sources",
  "/grant-sources": "Sources",
  "/admin": "Admin",
  "/posted-jobs": "Jobs to check",
};

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Pre-compiled matchers, most specific first. "[param]" segments match any
// single path segment, so real URLs like /opportunities/abc123/gaps resolve.
const CRUMB_PATTERNS = Object.entries(CRUMB_MAP)
  .filter(([key]) => key !== "/")
  .sort(([a], [b]) => b.length - a.length)
  .map(([key, label]) => ({
    label,
    regex: new RegExp(
      "^" +
        key
          .split("/")
          .map((seg) =>
            seg.startsWith("[") && seg.endsWith("]")
              ? "[^/]+"
              : escapeRegExp(seg),
          )
          .join("/") +
        "(?:/|$)",
    ),
  }));

/**
 * Resolve the breadcrumb label for a pathname. Falls back to a humanised
 * last path segment so the crumb never reads "Page".
 */
export function crumbLabelFor(path: string): string {
  const exact = CRUMB_MAP[path];
  if (exact) return exact;
  const match = CRUMB_PATTERNS.find((p) => p.regex.test(path));
  if (match) return match.label;
  const last = path.split("/").filter(Boolean).pop() ?? "";
  const words = decodeURIComponent(last).replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Home";
}

export function AppTopbar({ isGuest = false }: { isGuest?: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const label = crumbLabelFor(path);
  // Asking questions of your documents is a bid team tool, so roofers don't see it.
  const showSearch = isExtraPath(path);

  async function handleSignOut() {
    await send("/api/auth/logout");
    dropAllUnsaved();
    window.location.assign("/login");
  }

  useEffect(() => {
    if (!showSearch) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        router.push("/ask");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [router, showSearch]);

  return (
    <header className="topbar">
      {!isExtraPath(path) && (
        <Link href="/" className="brand topbar-logo">
          <Logo />
        </Link>
      )}
      <div className={isExtraPath(path) ? "crumb" : "crumb crumb-main"}>
        {isExtraPath(path) && path !== NAV_EXTRA.href ? (
          <Link
            href={NAV_EXTRA.href}
            style={{ color: "inherit", textDecoration: "none" }}
          >
            {NAV_EXTRA.label}
          </Link>
        ) : (
          <span>{PRODUCT_NAME}</span>
        )}
        <span className="crumb-sep">›</span>
        <b>{label}</b>
      </div>
      <div className="topbar-right">
        {showSearch && (
          <div
            className="search-pill"
            role="button"
            tabIndex={0}
            onClick={() => router.push("/ask")}
            onKeyDown={(e) => e.key === "Enter" && router.push("/ask")}
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="6.5" cy="6.5" r="5" />
              <path d="M10.5 10.5l3.5 3.5" />
            </svg>
            <span>Search your documents…</span>
            <kbd>⌘K</kbd>
          </div>
        )}

        <button
          className="icon-btn"
          onClick={() => window.dispatchEvent(new Event("show-welcome"))}
          aria-label="About this tool"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 7v1.5" />
            <circle cx="8" cy="11" r=".5" fill="currentColor" strokeWidth="0" />
            <path d="M6.5 5.5a1.5 1.5 0 0 1 3 0c0 1-1.5 1.5-1.5 2.5" />
          </svg>
        </button>

        {/* A guest can't sign back in, so signing out would lose their work. */}
        {isGuest ? (
          path !== "/login" && (
            <Link
              href={`/login?new=1&next=${encodeURIComponent(path)}`}
              className="btn sm"
            >
              Save my work
            </Link>
          )
        ) : (
          <button
            className="icon-btn"
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 2H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
              <path d="M10.5 11l3.5-3-3.5-3" />
              <path d="M14 8H6" />
            </svg>
          </button>
        )}
      </div>
    </header>
  );
}
