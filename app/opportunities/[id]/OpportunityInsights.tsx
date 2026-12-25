"use client";

import { useState, useEffect } from "react";

interface Insight {
  summary: string;
  key_points: string[];
  feasibility: string | null;
  gaps: string[];
  created_at: string;
}

export function OpportunityInsights({
  opportunityId,
}: {
  opportunityId: string;
}) {
  const [insight, setInsight] = useState<Insight | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/opportunities/${opportunityId}/insights`)
      .then((r) => r.json())
      .then((d: { insight: Insight | null }) => setInsight(d.insight))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [opportunityId]);

  async function generate() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/opportunities/${opportunityId}/insights`, {
        method: "POST",
      });
      const d = (await res.json()) as { insight?: Insight; error?: string };
      if (!res.ok || !d.insight) {
        setError(d.error ?? "We couldn't explain this one. Please try again.");
        return;
      }
      setInsight(d.insight);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: insight ? 14 : 4,
          flexWrap: "wrap",
        }}
      >
        <div className="eyebrow" style={{ margin: 0 }}>
          In plain English
        </div>
        {!loading && (
          <button className="btn ghost" onClick={generate} disabled={running}>
            {running
              ? "Reading…"
              : insight
                ? "Do it again"
                : "Explain this tender"}
          </button>
        )}
      </div>

      {error && (
        <p style={{ fontSize: 14, color: "var(--danger)", margin: "4px 0" }}>
          {error}
        </p>
      )}

      {!loading && !insight && !error && (
        <p style={{ fontSize: 15, color: "var(--muted)", lineHeight: 1.6 }}>
          Get a short summary of what the buyer wants and what you&apos;ll need
          to show them.
        </p>
      )}

      {insight && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <p
            style={{
              fontSize: 16,
              lineHeight: 1.65,
              color: "var(--ink)",
              margin: 0,
            }}
          >
            {insight.summary}
          </p>

          {insight.key_points.length > 0 && (
            <div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  color: "var(--muted)",
                  marginBottom: 6,
                }}
              >
                Key points
              </div>
              <ul
                style={{
                  margin: 0,
                  padding: "0 0 0 18px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 3,
                }}
              >
                {insight.key_points.map((p, i) => (
                  <li
                    key={i}
                    style={{
                      fontSize: 15,
                      color: "var(--ink-2)",
                      lineHeight: 1.5,
                    }}
                  >
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {insight.feasibility && (
            <div
              style={{
                padding: "10px 14px",
                background: "var(--surface-2)",
                borderRadius: "var(--r-sm)",
                border: "1px solid var(--border)",
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  color: "var(--muted)",
                  marginBottom: 4,
                }}
              >
                Is it realistic?
              </div>
              <p
                style={{
                  fontSize: 15,
                  color: "var(--ink-2)",
                  lineHeight: 1.55,
                  margin: 0,
                }}
              >
                {insight.feasibility}
              </p>
            </div>
          )}

          {insight.gaps.length > 0 && (
            <div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  color: "var(--warn)",
                  marginBottom: 6,
                }}
              >
                What you&apos;d need to show
              </div>
              <ul
                style={{
                  margin: 0,
                  padding: "0 0 0 18px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 3,
                }}
              >
                {insight.gaps.map((g, i) => (
                  <li
                    key={i}
                    style={{
                      fontSize: 15,
                      color: "var(--warn)",
                      lineHeight: 1.5,
                    }}
                  >
                    {g}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
