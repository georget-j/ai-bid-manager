"use client";

import { useEffect, useState } from "react";
import {
  formatCadence,
  formatSize,
  sourceState,
  type CatalogHealth,
} from "@/lib/catalog/health";

const TONE = {
  failing: "#dc2626",
  late: "#b45309",
  "catching up": "var(--ink-2)",
  "up to date": "#15803d",
};

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Never";

/** Whether every source is being read on schedule, and how much space it takes. */
export default function CatalogHealthPanel() {
  const [health, setHealth] = useState<CatalogHealth | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/catalog-health")
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Couldn't load");
        setHealth(body);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  if (error) {
    return (
      <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 16 }}>
        Couldn&apos;t check the update schedule: {error}
      </p>
    );
  }
  if (!health) return null;

  const now = new Date();
  const cell = { padding: "8px 20px", textAlign: "left" as const };
  return (
    <section className="card" style={{ marginBottom: 20, overflowX: "auto" }}>
      <p style={{ padding: "14px 20px 6px", fontSize: 13.5 }}>
        <strong>{health.live_tenders.toLocaleString("en-GB")}</strong> live
        tenders from {health.notices.toLocaleString("en-GB")} notices. The
        database is {formatSize(health.database_bytes)}.
      </p>
      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: "var(--muted)" }}>
            <th style={cell}>Source</th>
            <th style={cell}>Read</th>
            <th style={cell}>Complete up to</th>
            <th style={cell}>Next due</th>
            <th style={cell}>State</th>
          </tr>
        </thead>
        <tbody>
          {health.sources.map((s) => {
            const state = sourceState(s, now);
            return (
              <tr key={s.name} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={cell}>{s.display_name}</td>
                <td style={cell}>{formatCadence(s.cadence_minutes)}</td>
                <td style={cell}>{when(s.complete_to)}</td>
                <td style={cell}>
                  {new Date(s.next_due_at) <= now ? "Now" : when(s.next_due_at)}
                </td>
                <td style={{ ...cell, color: TONE[state] }}>
                  {state}
                  {s.failures > 0 && s.last_error ? `: ${s.last_error}` : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {health.manual_due.length > 0 && (
        <p style={{ padding: "10px 20px 14px", fontSize: 13 }}>
          Due a check by hand:{" "}
          {health.manual_due.map((m) => m.name).join(", ")}
        </p>
      )}
    </section>
  );
}
