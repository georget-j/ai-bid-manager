"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Home shows "Best for you" straight away, ranked with what we know. When the AI
 * hasn't read every job for this firm, this asks it to, then shows the new order.
 */
export function ReadJobs() {
  const router = useRouter();
  useEffect(() => {
    const leaving = new AbortController();
    fetch("/api/opportunities/recommendations", { signal: leaving.signal })
      .then((r) => {
        if (r.ok) router.refresh();
      })
      .catch(() => {});
    return () => leaving.abort();
  }, [router]);
  return null;
}
