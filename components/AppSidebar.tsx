"use client";

import { Logo } from "@/components/Logo";
import { PRODUCT_NAME } from "@/lib/product";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import {
  NAV_EXTRA,
  NAV_EXTRA_GROUPS,
  NAV_MAIN,
  NAV_OPERATOR,
  NAV_PLAN,
  isExtraPath,
  isItemActive,
  type NavItem,
} from "@/components/nav-items";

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
  isOperator = false,
  orgRole = null,
  userEmail = null,
  isGuest = false,
}: {
  isOperator?: boolean;
  orgRole?: string | null;
  userEmail?: string | null;
  isGuest?: boolean;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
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

  // Only what to show. The pages and the server check for themselves.
  function isVisible(item: NavItem) {
    if (item.operatorOnly) return isOperator;
    if (item.ownerAdmin) return !isGuest && canManageTeam;
    return true;
  }

  function renderItem(item: NavItem) {
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`nav-item ${isItemActive(path, item) ? "active" : ""}`}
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
        <Link href="/" className="brand" onClick={() => setOpen(false)}>
          <Logo />
        </Link>

        <nav className="nav-section">{NAV_MAIN.map(renderItem)}</nav>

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
          {renderItem(NAV_EXTRA)}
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

        <Link
          href="/account"
          className="sidebar-footer"
          onClick={() => setOpen(false)}
        >
          <div className="avatar petrol">
            {userEmail && !isGuest ? userEmail[0].toUpperCase() : "G"}
          </div>
          <div className="user-line">
            <div className="name">
              {isGuest ? "You're a guest" : (userEmail ?? PRODUCT_NAME)}
            </div>
            <div className="role">
              {isGuest ? "Create an account to keep your work" : "Your account"}
            </div>
          </div>
        </Link>
      </aside>
    </>
  );
}
