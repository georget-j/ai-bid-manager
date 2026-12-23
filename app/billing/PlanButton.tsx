"use client";

import { useState } from "react";

/** Opens Stripe's page for paying, or for managing a plan. */
export function PlanButton({
  label,
  next,
  primary = false,
}: {
  label: string;
  next: string | null;
  primary?: boolean;
}) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setOpening(true);
    setError(null);
    try {
      const res = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ next }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (res.ok && data.url) {
        window.location.assign(data.url);
        return;
      }
      setError(data.error ?? "That didn't work. Try again.");
    } catch {
      setError("That didn't work. Check your connection and try again.");
    }
    setOpening(false);
  }

  return (
    <>
      <button
        type="button"
        className={primary ? "btn primary lg" : "btn"}
        onClick={open}
        disabled={opening}
      >
        {opening ? "Opening…" : label}
      </button>
      {error && (
        <p
          role="alert"
          style={{ fontSize: 15, color: "var(--danger)", margin: "12px 0 0" }}
        >
          {error}
        </p>
      )}
    </>
  );
}
