"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Sends one change to the customer's job, then shows the page as it now is. */
export function useChange(jobKey: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(init: RequestInit, after?: () => void) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/my-job/${jobKey}`, init).catch(() => null);
    if (res?.ok) {
      if (after) after();
      else router.refresh();
    } else {
      const data = (await res?.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(data?.error ?? "That didn't save. Try again.");
    }
    setBusy(false);
  }

  return {
    busy,
    error,
    change: (body: { action: string; offer?: string }) =>
      send({
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    remove: () =>
      send({ method: "DELETE" }, () => window.location.assign("/post-a-job")),
  };
}
