"use client";

import { useState, useEffect, use } from "react";
import { OpportunityTabs } from "../OpportunityTabs";
import { withoutMarkdown } from "@/lib/plain-text";
import { BuyerWebResearch } from "./BuyerWebResearch";

interface BuyerInfo {
  name: string;
  region: string | null;
}

interface TenderSummary {
  id: string;
  title: string;
  status: string;
  value_amount: number | null;
  value_currency: string | null;
  deadline_at: string | null;
  published_at: string | null;
  source_url: string | null;
}

interface BuyerHistoryResponse {
  buyer: BuyerInfo | null;
  /** The list below is only their roofing work. */
  roofing?: boolean;
  stats: { total: number } | null;
  opportunities: TenderSummary[];
}

const STATUS_LABELS: Record<string, string> = {
  active: "Open now",
  awarded: "Contract given",
  closed: "Closed",
  cancelled: "Cancelled",
  planned: "Coming up",
};

function formatValue(amount: number | null, currency = "GBP") {
  if (!amount) return null;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: currency || "GBP",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function BuyerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [history, setHistory] = useState<BuyerHistoryResponse | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [briefing, setBriefing] = useState<string>("");
  const [generatingBriefing, setGeneratingBriefing] = useState(false);
  const [briefingStarted, setBriefingStarted] = useState(false);

  useEffect(() => {
    fetch(`/api/opportunities/${id}/buyer-history`)
      .then((r) => r.json())
      .then((d: BuyerHistoryResponse) => setHistory(d))
      .catch(() => setHistory({ buyer: null, stats: null, opportunities: [] }))
      .finally(() => setLoadingHistory(false));
  }, [id]);

  async function generateBriefing(force = false) {
    setGeneratingBriefing(true);
    setBriefingStarted(true);
    setBriefing("");
    try {
      const res = await fetch(
        `/api/opportunities/${id}/buyer-research${force ? "?refresh=true" : ""}`,
        { method: "POST" },
      );
      if (!res.body) return;
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        setBriefing((prev) => prev + dec.decode(value, { stream: true }));
      }
    } finally {
      setGeneratingBriefing(false);
    }
  }

  return (
    <div style={{ maxWidth: 840 }}>
      <OpportunityTabs id={id} />

      {loadingHistory ? (
        <div className="card card-pad">
          <p style={{ fontSize: 15, color: "var(--muted)" }}>Loading…</p>
        </div>
      ) : !history?.buyer ? (
        <div className="card card-pad">
          <p style={{ fontSize: 15, color: "var(--muted)" }}>
            The notice doesn&apos;t name a buyer.
          </p>
        </div>
      ) : (
        <>
          {/* Buyer profile */}
          <div className="card card-pad" style={{ marginBottom: 16 }}>
            <h2
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: "var(--ink)",
                marginBottom: 4,
              }}
            >
              {history.buyer.name}
            </h2>
            {history.buyer.region && (
              <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>
                {history.buyer.region}
              </p>
            )}
          </div>

          {/* What they bought before */}
          {history.stats && history.stats.total > 0 && (
            <div className="card card-pad" style={{ marginBottom: 16 }}>
              <h2 style={{ fontSize: 18, fontWeight: 600, margin: "0 0 8px" }}>
                {history.roofing
                  ? "Roofing work they've asked for before"
                  : "What they've asked for before"}
              </h2>
              {history.opportunities.length > 0 && (
                <>
                  <div style={{ fontSize: 14 }}>
                    {history.opportunities.map((opp) => {
                      return (
                        <div
                          key={opp.id}
                          style={{
                            padding: "10px 0",
                            borderTop: "1px solid var(--border)",
                          }}
                        >
                          <p style={{ fontSize: 15, margin: 0 }}>
                            {opp.source_url ? (
                              <a
                                href={opp.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: "var(--accent)" }}
                              >
                                {opp.title} ↗
                              </a>
                            ) : (
                              opp.title
                            )}
                          </p>
                          <p
                            style={{ color: "var(--muted)", margin: "2px 0 0" }}
                          >
                            {[
                              formatValue(
                                opp.value_amount,
                                opp.value_currency ?? "GBP",
                              ),
                              formatDate(opp.published_at),
                              STATUS_LABELS[opp.status],
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* AI Buyer briefing */}
          <div className="card card-pad" style={{ marginBottom: 16 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: briefingStarted ? 12 : 0,
              }}
            >
              <div style={{ flex: "1 1 260px" }}>
                <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>
                  Tips for this buyer
                </h2>
                <p
                  style={{
                    fontSize: 14,
                    color: "var(--muted)",
                    marginTop: 2,
                  }}
                >
                  What they care about, and what to put in your answer. Written
                  by AI from this tender and their past ones.
                </p>
              </div>
              {!briefingStarted && (
                <button
                  className="btn primary"
                  onClick={() => generateBriefing()}
                  style={{ flexShrink: 0 }}
                >
                  Get tips
                </button>
              )}
              {briefingStarted && !generatingBriefing && (
                <button
                  className="btn ghost"
                  onClick={() => generateBriefing(true)}
                  style={{ flexShrink: 0 }}
                >
                  Write them again
                </button>
              )}
            </div>

            {generatingBriefing && !briefing && (
              <p style={{ fontSize: 15, color: "var(--muted)" }}>Writing…</p>
            )}

            {briefing && (
              <div
                style={{
                  whiteSpace: "pre-wrap",
                  fontSize: 15,
                  lineHeight: 1.75,
                  color: "var(--ink)",
                  background: "var(--surface-2)",
                  borderLeft: "3px solid var(--accent)",
                  borderRadius: "0 var(--r-sm) var(--r-sm) 0",
                  padding: "14px 18px",
                }}
              >
                {withoutMarkdown(briefing)}
                {generatingBriefing && (
                  <span
                    style={{
                      display: "inline-block",
                      width: 8,
                      height: 14,
                      background: "var(--accent)",
                      marginLeft: 2,
                      verticalAlign: "text-bottom",
                      animation: "blink 1s step-start infinite",
                    }}
                  />
                )}
              </div>
            )}
          </div>

          {/* Online (web-search) research — buyer + named people, with citations */}
          <BuyerWebResearch opportunityId={id} />
        </>
      )}
    </div>
  );
}
