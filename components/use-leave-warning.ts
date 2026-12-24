"use client";

import { useEffect } from "react";

const QUESTION =
  "You have changes you haven't saved. Leave without saving them?";

/**
 * Asks before unsaved changes are lost: closing or reloading the page, and links
 * inside the site. The browser's Back button inside the site can't be held.
 */
export function useLeaveWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      // Other sites get the browser's own question.
      if (link.target === "_blank" || link.origin !== location.origin) return;
      if (link.pathname === location.pathname && link.hash) return;
      if (confirm(QUESTION)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", onUnload);
    // Before the router sees the click.
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [unsaved]);
}
