"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** How long to wait after the last change before saving it. */
const PAUSE_MS = 900;

/**
 * Keeps a quote or safety plan saved while someone fills it in, so nothing is lost
 * when a phone call or a lost signal interrupts them.
 */
export function usePaperwork<T>(
  opportunityId: string,
  field: "quote" | "safety_plan",
  initial: T,
) {
  const [form, setForm] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  /** The last change that isn't saved yet. */
  const unsaved = useRef<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Saves go one after another, so an older one can't land last. */
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  const url = `/api/opportunities/${opportunityId}/paperwork`;

  const save = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const value = unsaved.current;
      if (value === null) return true;
      setStatus("saving");
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      }).catch(() => null);
      if (res?.ok) {
        // Something may have changed while this was on its way.
        if (unsaved.current === value) unsaved.current = null;
        setStatus("saved");
        setError(null);
        return true;
      }
      const data = (await res?.json().catch(() => null)) as {
        error?: string;
      } | null;
      setStatus("idle");
      setError(
        data?.error ?? "That didn't save. Check your connection and try again.",
      );
      return false;
    });
    return queue.current;
  }, [url, field]);

  const change = useCallback(
    (next: T) => {
      setForm(next);
      setStatus("idle");
      unsaved.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), PAUSE_MS);
    },
    [save],
  );

  useEffect(() => {
    const leave = () => {
      if (unsaved.current === null) return;
      void fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: unsaved.current }),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      clearTimeout(timer.current);
      leave();
    };
  }, [url, field]);

  return { form, change, save, status, error };
}
