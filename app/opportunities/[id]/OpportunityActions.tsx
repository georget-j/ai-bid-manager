"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { fitLabel } from "@/lib/fit-labels";
import type { RecommendedAction } from "@/lib/procurement/types";

interface Client {
  id: string;
  name: string;
  vertical: string | null;
}

interface ScoringResult {
  fitScore: number;
  readinessScore: number;
  recommendedAction: RecommendedAction;
  reasons: string[];
  risks: string[];
  missingRequirements: string[];
}

export function OpportunityActions({
  opportunityId,
  started,
  saved,
  closed,
  sourceUrl,
}: {
  opportunityId: string;
  /** The firm already has questions to answer for this tender. */
  started: boolean;
  /** It is already in My bids. */
  saved: boolean;
  /** Too late to send a new bid. */
  closed: boolean;
  sourceUrl: string | null;
}) {
  const [analysing, setAnalysing] = useState(false);
  const [addingPipeline, setAddingPipeline] = useState(false);
  const [score, setScore] = useState<ScoringResult | null>(null);
  const [pipelineAdded, setPipelineAdded] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>("");

  useEffect(() => {
    fetch(`/api/opportunities/${opportunityId}/pipeline-status`)
      .then((r) => r.json())
      .then((d: { saved?: boolean; client_id?: string | null }) => {
        if (d.saved) {
          setPipelineAdded(true);
          if (d.client_id) setSelectedClientId(d.client_id);
        }
      })
      .catch(() => {});
    fetch("/api/clients?status=active")
      .then((r) => r.json())
      .then((data: Client[]) => setClients(data))
      .catch(() => {});
  }, [opportunityId]);

  async function analyse() {
    setAnalysing(true);
    setError(null);
    try {
      const res = await fetch(`/api/opportunities/${opportunityId}/analyse`, {
        method: "POST",
      });
      const data = (await res.json()) as ScoringResult & {
        error?: string;
        profileRequired?: boolean;
      };
      if (!res.ok) {
        setError(
          data.profileRequired
            ? "profile-required"
            : (data.error ?? "We couldn't check that. Try again."),
        );
      } else {
        setScore(data);
      }
    } catch {
      setError("Network error — please try again.");
    } finally {
      setAnalysing(false);
    }
  }

  async function addToPipeline() {
    setAddingPipeline(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/opportunities/${opportunityId}/add-to-pipeline`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            client_id: selectedClientId || null,
          }),
        },
      );
      if (res.ok) {
        setPipelineAdded(true);
      } else {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "That didn't save. Try again.");
      }
    } catch {
      setError("Network error — please try again.");
    } finally {
      setAddingPipeline(false);
    }
  }

  const fit = fitLabel(score?.recommendedAction);

  return (
    <div>
      {/* Client selector */}
      {clients.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <span style={{ fontSize: 14, color: "var(--muted)", flexShrink: 0 }}>
            Client:
          </span>
          <select
            value={selectedClientId}
            onChange={(e) => setSelectedClientId(e.target.value)}
            disabled={pipelineAdded}
            style={{
              fontSize: 14,
              padding: "4px 8px",
              border: "1px solid var(--border)",
              borderRadius: "var(--r-sm)",
              background: "var(--surface-2)",
              color: selectedClientId ? "var(--ink)" : "var(--muted)",
              cursor: pipelineAdded ? "default" : "pointer",
            }}
          >
            <option value="">No client assigned</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {selectedClientId && !pipelineAdded && (
            <Link
              href={`/clients/${selectedClientId}`}
              style={{ fontSize: 14, color: "var(--muted)" }}
            >
              View client →
            </Link>
          )}
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {(started || !closed) && (
          <Link
            href={`/opportunities/${opportunityId}/rfp`}
            className="btn primary"
          >
            {started ? "Carry on with your answer" : "Start your answer"}
          </Link>
        )}
        <button
          className="btn"
          onClick={addToPipeline}
          disabled={addingPipeline || pipelineAdded}
          style={
            pipelineAdded ? { color: "var(--success)", opacity: 1 } : undefined
          }
        >
          {pipelineAdded
            ? "✓ In My bids"
            : addingPipeline
              ? "Saving…"
              : "Save for later"}
        </button>
        <button className="btn" onClick={analyse} disabled={analysing}>
          {analysing ? "Checking…" : "Does it suit us?"}
        </button>
        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn ghost"
          >
            See the buyer&apos;s notice ↗
          </a>
        )}
      </div>

      {error && (
        <div
          style={{
            marginTop: 10,
            padding: "8px 12px",
            borderRadius: "var(--r-sm)",
            background: "var(--danger-tint)",
            color: "var(--danger)",
            fontSize: 14,
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          {error === "profile-required" ? (
            <>
              We need to know about your business first.{" "}
              <Link
                href="/profile"
                style={{ color: "var(--danger)", fontWeight: 600 }}
              >
                Add your details
              </Link>
            </>
          ) : (
            error
          )}
        </div>
      )}

      {/* Scoring result */}
      {score && (
        <div className="card" style={{ marginTop: 16, overflow: "hidden" }}>
          <div
            style={{
              padding: "14px 20px",
              borderBottom: "1px solid var(--border)",
              display: "flex",
              gap: 16,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontSize: 15,
                fontWeight: 600,
                padding: "4px 12px",
                borderRadius: 999,
                background: fit?.bg,
                color: fit?.color,
              }}
            >
              {fit?.label}
            </span>
          </div>

          {score.reasons.length > 0 && (
            <div
              style={{
                padding: "12px 20px",
                borderBottom: "1px solid var(--border)",
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.07em",
                  color: "var(--success)",
                  marginBottom: 8,
                }}
              >
                Why it suits you
              </div>
              {score.reasons.map((r) => (
                <div
                  key={r}
                  style={{
                    fontSize: 15,
                    color: "var(--ink-2)",
                    marginBottom: 4,
                    display: "flex",
                    gap: 8,
                  }}
                >
                  <span style={{ color: "var(--success)", flexShrink: 0 }}>
                    ✓
                  </span>
                  {r}
                </div>
              ))}
            </div>
          )}

          {score.risks.length > 0 && (
            <div
              style={{
                padding: "12px 20px",
                borderBottom:
                  score.missingRequirements.length > 0
                    ? "1px solid var(--border)"
                    : "none",
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.07em",
                  color: "var(--danger)",
                  marginBottom: 8,
                }}
              >
                Watch out for
              </div>
              {score.risks.map((r) => (
                <div
                  key={r}
                  style={{
                    fontSize: 15,
                    color: "var(--ink-2)",
                    marginBottom: 4,
                    display: "flex",
                    gap: 8,
                  }}
                >
                  <span style={{ color: "var(--danger)", flexShrink: 0 }}>
                    ⚠
                  </span>
                  {r}
                </div>
              ))}
            </div>
          )}

          {score.missingRequirements.length > 0 && (
            <div style={{ padding: "12px 20px" }}>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.07em",
                  color: "var(--warn)",
                  marginBottom: 8,
                }}
              >
                What to add
              </div>
              {score.missingRequirements.map((r) => (
                <div
                  key={r}
                  style={{
                    fontSize: 15,
                    color: "var(--ink-2)",
                    marginBottom: 4,
                    display: "flex",
                    gap: 8,
                  }}
                >
                  <span style={{ color: "var(--warn)", flexShrink: 0 }}>→</span>
                  {r}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
