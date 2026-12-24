"use client";

import { useState, useEffect } from "react";

interface LifecycleEvent {
  date: string;
  tags: string[];
  stage: string;
  title: string;
}

interface Lifecycle {
  supported: boolean;
  ocid?: string;
  ftsUrl?: string | null;
  events?: LifecycleEvent[];
}

const STAGE_LABEL: Record<string, string> = {
  planning: "Early notice",
  tender: "Open for bids",
  award: "Result",
  contract: "Contract signed",
  implementation: "Work under way",
};

const STAGE_COLOR: Record<string, string> = {
  planning: "var(--accent)",
  tender: "var(--success)",
  award: "var(--warn)",
  contract: "#6366f1",
  implementation: "#0891b2",
  unknown: "#9ca3af",
};

function stageColor(stage: string): string {
  return STAGE_COLOR[stage] ?? STAGE_COLOR.unknown;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function OpportunityLifecycle({
  opportunityId,
}: {
  opportunityId: string;
}) {
  const [data, setData] = useState<Lifecycle | null>(null);

  useEffect(() => {
    fetch(`/api/opportunities/${opportunityId}/lifecycle`)
      .then((r) => r.json())
      .then((d: Lifecycle) => setData(d))
      .catch(() => {});
  }, [opportunityId]);

  // Only Find a Tender notices have a record-package lifecycle.
  if (!data || !data.supported) return null;
  const events = data.events ?? [];
  if (events.length === 0) return null;

  return (
    <div style={{ marginBottom: 16 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 14,
          flexWrap: "wrap",
        }}
      >
        <div className="eyebrow" style={{ margin: 0 }}>
          What the buyer has published
        </div>
        {data.ftsUrl && (
          <a
            href={data.ftsUrl}
            target="_blank"
            rel="noreferrer"
            style={{
              fontSize: 14,
              color: "var(--accent)",
              textDecoration: "none",
            }}
          >
            View on Find a Tender ↗
          </a>
        )}
      </div>

      {/* Timeline (newest first) */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {events.map((e, i) => (
          <div key={i} style={{ display: "flex", gap: 12 }}>
            {/* rail */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                width: 12,
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  background: stageColor(e.stage),
                  marginTop: 4,
                  flexShrink: 0,
                }}
              />
              {i < events.length - 1 && (
                <span
                  style={{
                    flex: 1,
                    width: 2,
                    background: "var(--border)",
                    marginTop: 2,
                  }}
                />
              )}
            </div>
            {/* content */}
            <div style={{ paddingBottom: i < events.length - 1 ? 14 : 0 }}>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: stageColor(e.stage),
                  }}
                >
                  {STAGE_LABEL[e.stage] ?? "Notice"}
                </span>
                <span style={{ fontSize: 14, color: "var(--muted)" }}>
                  {fmtDate(e.date)}
                </span>
              </div>
              <div
                style={{
                  fontSize: 15,
                  color: "var(--ink)",
                  lineHeight: 1.45,
                  marginTop: 2,
                }}
              >
                {e.title}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
