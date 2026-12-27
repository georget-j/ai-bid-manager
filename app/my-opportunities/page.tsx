"use client";

import { LocalOnlyBadge } from "@/components/LocalOnlyBadge";
import { useState, useEffect } from "react";
import Link from "next/link";
import { FIND_WORK_TABS, PageTabs } from "@/components/PageTabs";
import { fitLabel } from "@/lib/fit-labels";
import { jobDaysLeft } from "@/lib/dates";
import { shortPounds } from "@/lib/money";
import {
  missingBasics,
  type ProfileCompletenessFields,
} from "@/lib/setup-flow";

interface Recommendation {
  id: string;
  title: string;
  buyer_name: string | null;
  region: string | null;
  deadline_at: string | null;
  value_amount: string | number | null;
  value_currency: string | null;
  procurement_stage: string;
  fit_score: number;
  readiness_score: number;
  recommended_action: string;
  reasons: string[];
  risks: string[];
  local_only: string | null;
  saved: boolean;
}

// Session-scoped: dismissing the chip hides it until the browser tab is closed.
const PROFILE_CHIP_DISMISS_KEY = "profile-strength-chip-dismissed";

/** Shown while any of the basics on My business are empty. */
function MissingBasics() {
  const [missing, setMissing] = useState<string[]>([]);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem(PROFILE_CHIP_DISMISS_KEY)) return;
    fetch("/api/profile")
      .then((r) => r.json())
      .then((d: { profile?: ProfileCompletenessFields | null }) => {
        if (d.profile) setMissing(missingBasics(d.profile));
      })
      .catch(() => {});
  }, []);

  if (hidden || missing.length === 0) return null;

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        fontSize: 14,
        color: "var(--ink-2)",
        background: "var(--surface-2)",
        border: "1px solid var(--border)",
        borderRadius: 999,
        padding: "4px 12px",
        marginBottom: 16,
      }}
    >
      <span>
        For better matches, add: {missing.join(", ").toLowerCase()}.{" "}
        <Link href="/profile" style={{ color: "var(--accent)" }}>
          Add details
        </Link>
      </span>
      <button
        aria-label="Hide this for now"
        onClick={() => {
          sessionStorage.setItem(PROFILE_CHIP_DISMISS_KEY, "1");
          setHidden(true);
        }}
        style={{
          border: "none",
          background: "none",
          color: "var(--muted)",
          cursor: "pointer",
          fontSize: 14,
          padding: 0,
          lineHeight: 1,
        }}
      >
        ✕
      </button>
    </div>
  );
}

type LeftOut = "area" | "size" | "kind" | "word" | "buyer" | "work";

const LEFT_OUT: Record<LeftOut, string> = {
  area: "areas",
  size: "job size",
  kind: "kinds of roof",
  word: "words to leave out",
  buyer: "buyers to leave out",
  work: "kind of work",
};

/** "areas, job size or kinds of roof" */
function orList(words: string[]): string {
  return words.join(", ").replace(/, ([^,]*)$/, " or $1");
}

function formatValue(amount: string | number | null) {
  if (!amount) return null;
  const n = Number(amount);
  if (isNaN(n)) return null;
  return shortPounds(n);
}

function formatDeadline(iso: string | null) {
  if (!iso) return null;
  const days = jobDaysLeft(iso);
  const label = new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/London",
  });
  return { label, urgent: days >= 0 && days <= 7, overdue: days < 0 };
}

export default function BestForYouPage() {
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(true);
  const [failed, setFailed] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<{ count: number; why: LeftOut[] }>({
    count: 0,
    why: [],
  });
  const [noProfile, setNoProfile] = useState(false);

  useEffect(() => {
    fetch("/api/opportunities/recommendations")
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then(
        (d: {
          recommendations?: Recommendation[];
          reason?: string;
          leftOut?: typeof leftOut;
        }) => {
          if (d.reason === "no-profile") setNoProfile(true);
          else setRecs(d.recommendations ?? []);
          if (d.leftOut) setLeftOut(d.leftOut);
        },
      )
      .catch(() => setFailed(true))
      .finally(() => setLoadingRecs(false));
  }, []);

  async function saveOpportunity(opportunityId: string) {
    setSavingId(opportunityId);
    try {
      const res = await fetch(
        `/api/opportunities/${opportunityId}/add-to-pipeline`,
        { method: "POST" },
      );
      if (res.ok) {
        setRecs((prev) =>
          prev.map((r) => (r.id === opportunityId ? { ...r, saved: true } : r)),
        );
      }
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div style={{ maxWidth: 960 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>Find work</h1>
        <p className="subtitle">
          Open jobs that suit your areas and job size, best fit first.
        </p>
      </div>
      <PageTabs tabs={FIND_WORK_TABS} />
      <MissingBasics />

      {noProfile && (
        <div
          className="card card-pad"
          style={{
            background: "var(--accent-tint)",
            padding: "20px 24px",
          }}
        >
          <p
            style={{
              fontSize: 15,
              color: "var(--ink-2)",
              lineHeight: 1.6,
            }}
          >
            <Link href="/profile" style={{ color: "var(--accent)" }}>
              Tell us about your business
            </Link>{" "}
            to see the tenders that suit you.
          </p>
        </div>
      )}

      {failed && (
        <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
          We couldn&apos;t load your matches. Refresh the page to try again.
        </p>
      )}

      {!noProfile && loadingRecs && (
        <div className="card card-pad" style={{ padding: "24px 20px" }}>
          <p style={{ fontSize: 15, color: "var(--muted)" }}>
            Reading the open jobs to find the ones that suit you…
          </p>
        </div>
      )}

      {!noProfile && !failed && !loadingRecs && recs.length === 0 && (
        <div className="card card-pad" style={{ padding: "24px 20px" }}>
          <p style={{ fontSize: 15, color: "var(--muted)" }}>
            Nothing suits you right now. New jobs arrive every day, or you can
            look in All open jobs.
          </p>
        </div>
      )}

      {!noProfile && recs.length > 0 && (
        <div className="card" style={{ overflow: "hidden" }}>
          {recs.map((rec, i) => {
            const deadline = formatDeadline(rec.deadline_at);
            const value = formatValue(rec.value_amount);
            const isSaving = savingId === rec.id;
            const fit = fitLabel(rec.recommended_action);
            return (
              <div
                key={rec.id}
                style={{
                  padding: "16px 20px",
                  borderBottom:
                    i < recs.length - 1 ? "1px solid var(--border)" : "none",
                  display: "flex",
                  gap: 16,
                  alignItems: "flex-start",
                  opacity: isSaving ? 0.6 : 1,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginBottom: 4,
                      flexWrap: "wrap",
                    }}
                  >
                    <Link
                      href={`/opportunities/${rec.id}`}
                      style={{
                        fontWeight: 500,
                        fontSize: 15,
                        color: "var(--ink)",
                        textDecoration: "none",
                      }}
                    >
                      {rec.title}
                    </Link>
                    {fit && (
                      <span
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          padding: "1px 8px",
                          borderRadius: 999,
                          color: fit.color,
                          background: fit.bg,
                        }}
                      >
                        {fit.label}
                      </span>
                    )}
                    <LocalOnlyBadge place={rec.local_only} />
                  </div>

                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      fontSize: 14,
                      color: "var(--muted)",
                      flexWrap: "wrap",
                      marginBottom: rec.reasons.length > 0 ? 6 : 0,
                    }}
                  >
                    {rec.buyer_name && <span>{rec.buyer_name}</span>}
                    {value && (
                      <>
                        <span>·</span>
                        <span style={{ fontFamily: "var(--font-mono)" }}>
                          {value}
                        </span>
                      </>
                    )}
                    {deadline && (
                      <>
                        <span>·</span>
                        <span
                          style={{
                            color: deadline.urgent
                              ? "var(--danger)"
                              : "var(--muted)",
                            fontWeight: deadline.urgent ? 600 : 400,
                          }}
                        >
                          {deadline.overdue
                            ? "Closed"
                            : `Due ${deadline.label}`}
                        </span>
                      </>
                    )}
                  </div>

                  {rec.reasons.length > 0 && (
                    <div
                      style={{
                        fontSize: 14,
                        color: "var(--ink-2)",
                        lineHeight: 1.5,
                      }}
                    >
                      {rec.reasons.slice(0, 2).join(" · ")}
                    </div>
                  )}
                </div>

                <button
                  className="btn"
                  onClick={() => saveOpportunity(rec.id)}
                  disabled={isSaving || rec.saved}
                  style={{
                    flexShrink: 0,
                  }}
                >
                  {rec.saved ? "✓ Saved" : isSaving ? "Saving…" : "Save"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {leftOut.count > 0 && (
        <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 16 }}>
          We left out {leftOut.count} job{leftOut.count === 1 ? "" : "s"} that{" "}
          {leftOut.count === 1 ? "doesn" : "don"}&apos;t match your{" "}
          {orList(leftOut.why.map((w) => LEFT_OUT[w]))}.{" "}
          <Link href="/profile" style={{ color: "var(--accent)" }}>
            Change what you want
          </Link>
        </p>
      )}
    </div>
  );
}
