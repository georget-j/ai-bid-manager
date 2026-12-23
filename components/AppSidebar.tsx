"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  NAV_EXTRA,
  NAV_EXTRA_GROUPS,
  NAV_MAIN,
  NAV_OPERATOR,
  NAV_PLAN,
  isExtraPath,
  isNavActive,
  type NavItem,
} from "@/components/nav-items";

// Static external "store" for hydration detection: the server snapshot is
// false and the client snapshot is true, so server HTML and the hydration
// render agree (both false) and React re-renders once hydration completes.
const emptySubscribe = () => () => {};

const HELP_ICON = (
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
    <path d="M6.5 5.5a1.5 1.5 0 0 1 3 0c0 1-1.5 1.5-1.5 2.5" />
    <circle cx="8" cy="11" r=".5" fill="currentColor" />
  </svg>
);

export function AppSidebar({
  isOperator: isOperatorProp = false,
  orgRole: orgRoleProp = null,
  userEmail: userEmailProp,
  isGuest = false,
}: {
  isOperator?: boolean;
  orgRole?: string | null;
  userEmail?: string | null;
  isGuest?: boolean;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  // mounted ensures server HTML and client initial render agree (both false),
  // eliminating hydration mismatches. Role-gated items only render post-mount.
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  // Read the role cookies set by middleware on every authenticated request.
  // Synchronous — no round-trip, no race. UI hint only; server gates enforce.
  const cookieRoles = useMemo(() => {
    if (!mounted) return null;
    const read = (name: string) =>
      document.cookie
        .split("; ")
        .find((r) => r.startsWith(`${name}=`))
        ?.split("=")[1];
    const role = read("x-org-role");
    return {
      isOperator: read("x-is-operator") === "1",
      orgRole: role ? decodeURIComponent(role) : null,
    };
  }, [mounted]);
  const isOperator = cookieRoles ? cookieRoles.isOperator : isOperatorProp;
  const orgRole = cookieRoles
    ? (cookieRoles.orgRole ?? orgRoleProp)
    : orgRoleProp;
  const [userEmail] = useState(userEmailProp ?? null);
  const canManageTeam = orgRole === "owner" || orgRole === "admin";

  useEffect(() => {
    const toggle = () => setOpen((v) => !v);
    const close = () => setOpen(false);
    window.addEventListener("toggle-sidebar", toggle);
    window.addEventListener("close-sidebar", close);
    return () => {
      window.removeEventListener("toggle-sidebar", toggle);
      window.removeEventListener("close-sidebar", close);
    };
  }, []);

  // Role-gated items only render post-mount; server gates still enforce access.
  function isVisible(item: NavItem) {
    if (item.operatorOnly) return mounted && isOperator;
    if (item.ownerAdmin) return mounted && !isGuest && canManageTeam;
    return true;
  }

  function renderItem(item: NavItem) {
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`nav-item ${isNavActive(path, item.href, item.exact) ? "active" : ""}`}
        onClick={() => setOpen(false)}
      >
        <span className="nav-icon">{item.icon}</span>
        {item.label}
      </Link>
    );
  }

  const operatorItems = NAV_OPERATOR.filter(isVisible);

  return (
    <>
      <div
        className={`sidebar-scrim${open ? " sidebar-open" : ""}`}
        onClick={() => setOpen(false)}
      />
      <aside className={`sidebar${open ? " sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">B</div>
          <div className="brand-text">
            AI Bid Manager
            <small>Roofing tenders</small>
          </div>
        </div>

        <nav className="nav-section">{NAV_MAIN.map(renderItem)}</nav>

        <nav className="nav-section" style={{ marginTop: 8 }}>
          {renderItem(NAV_EXTRA)}
        </nav>

        {isExtraPath(path) &&
          path !== NAV_EXTRA.href &&
          NAV_EXTRA_GROUPS.map((group) => {
            const items = group.items.filter(isVisible);
            if (items.length === 0) return null;
            return (
              <nav
                key={group.label}
                className="nav-section"
                style={{ marginTop: 8 }}
              >
                <div className="nav-group-label">{group.label}</div>
                {items.map(renderItem)}
              </nav>
            );
          })}

        <div style={{ flex: 1 }} />

        <nav className="nav-section">
          {renderItem(NAV_PLAN)}
          <button
            className="nav-item"
            onClick={() => window.dispatchEvent(new Event("show-welcome"))}
          >
            <span className="nav-icon">{HELP_ICON}</span>
            Help
          </button>
          {operatorItems.length > 0 && (
            <>
              <div className="nav-group-label">Operator</div>
              {operatorItems.map(renderItem)}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="avatar petrol">
            {userEmail ? userEmail[0].toUpperCase() : "B"}
          </div>
          <div className="user-line">
            <div
              className="name"
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {isGuest ? "Guest workspace" : (userEmail ?? "AI Bid Manager")}
            </div>
            <div className="role">
              {isGuest
                ? "Private browser session"
                : orgRole
                  ? orgRole.charAt(0).toUpperCase() + orgRole.slice(1)
                  : "Member"}
              {!isGuest && isOperator ? " · Operator" : ""}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
