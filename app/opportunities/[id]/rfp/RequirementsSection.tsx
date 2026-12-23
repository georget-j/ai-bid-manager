"use client";

import { useState, useEffect } from "react";
import { draftAnswers } from "@/lib/draft-answers-client";
import { hasGaps } from "@/lib/opportunity-answers";

interface OppQuestion {
  id: string;
  question_text: string;
  section_ref: string | null;
  source_document: string | null;
  question_class: string;
  word_limit: number | null;
  is_mandatory: boolean;
  priority: string | null;
  ai_draft: string | null;
  answer_status: string;
  confidence_level: string | null;
  confidence_score: number | null;
  confidence_reason: string | null;
  citations: Array<{
    source_title: string;
    excerpt: string;
    relevance: string;
  }> | null;
}

// Importance ordering: mandatory first, then AI priority high→low, stable within.
const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };

function byImportance(a: OppQuestion, b: OppQuestion): number {
  if (a.is_mandatory !== b.is_mandatory) return a.is_mandatory ? -1 : 1;
  const pa = PRIORITY_RANK[a.priority ?? "medium"] ?? 1;
  const pb = PRIORITY_RANK[b.priority ?? "medium"] ?? 1;
  return pa - pb;
}

function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

// ── Per-requirement card ──────────────────────────────────────────────────────

function RequirementCard({
  req,
  opportunityId,
  onUpdate,
  onAnswered,
  onApproval,
}: {
  req: OppQuestion;
  opportunityId: string;
  onUpdate: (updated: OppQuestion) => void;
  onAnswered: () => Promise<void>;
  onApproval?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(req.ai_draft ?? "");
  const [saving, setSaving] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCitations, setShowCitations] = useState(false);

  // Keep draft in sync if parent updates (render-time state adjust — the
  // documented "adjust state when props change" pattern; skipped while editing)
  const [prevSync, setPrevSync] = useState({ ai_draft: req.ai_draft, editing });
  if (prevSync.ai_draft !== req.ai_draft || prevSync.editing !== editing) {
    setPrevSync({ ai_draft: req.ai_draft, editing });
    if (!editing) setDraft(req.ai_draft ?? "");
  }

  async function startAnswering() {
    setAnswering(true);
    try {
      await draftAnswers(opportunityId, [req.id]);
      await onAnswered();
    } finally {
      setAnswering(false);
    }
  }

  async function saveDraft(approve = false) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/opportunities/${opportunityId}/questions/${req.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ai_draft: draft,
            answer_status: approve ? "approved" : "drafted",
          }),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as { question: OppQuestion };
        onUpdate(data.question);
        setEditing(false);
        if (approve) onApproval?.();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "We couldn't save that. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function approve() {
    setSaving(true);
    try {
      const res = await fetch(
        `/api/opportunities/${opportunityId}/questions/${req.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answer_status: "approved" }),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as { question: OppQuestion };
        onUpdate(data.question);
        onApproval?.();
      }
    } finally {
      setSaving(false);
    }
  }

  async function unapprove() {
    setSaving(true);
    try {
      const res = await fetch(
        `/api/opportunities/${opportunityId}/questions/${req.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answer_status: "drafted" }),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as { question: OppQuestion };
        onUpdate(data.question);
        onApproval?.();
      }
    } finally {
      setSaving(false);
    }
  }

  const statusColor =
    req.answer_status === "approved"
      ? "var(--success)"
      : req.answer_status === "drafted" || req.answer_status === "needs-review"
        ? "var(--warn)"
        : "var(--muted)";

  const statusLabel =
    req.answer_status === "approved"
      ? "✓ Done"
      : req.answer_status === "drafted"
        ? "Check the draft"
        : req.answer_status === "needs-review"
          ? "Needs you"
          : "Not started";

  const wc = wordCount(draft);

  return (
    <div
      className="card"
      style={{
        padding: "14px 18px",
        borderLeft: `3px solid ${
          req.answer_status === "approved"
            ? "var(--success)"
            : req.answer_status === "needs-review"
              ? "var(--warn)"
              : req.answer_status === "drafted"
                ? "var(--accent)"
                : "var(--border)"
        }`,
      }}
    >
      {/* Header row */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          marginBottom: 8,
          flexWrap: "wrap",
        }}
      >
        <div style={{ flexBasis: "100%", minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              gap: 6,
              alignItems: "center",
              marginBottom: 4,
              flexWrap: "wrap",
            }}
          >
            {req.source_document && (
              <span
                title="Where this came from"
                style={{
                  fontSize: 13,
                  color: "var(--muted)",
                  background: "var(--surface-2)",
                  border: "1px solid var(--border)",
                  borderRadius: 999,
                  padding: "1px 7px",
                  maxWidth: 220,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {req.source_document}
              </span>
            )}
            {req.section_ref && (
              <span
                style={{
                  fontSize: 13,
                  color: "var(--muted)",
                  fontFamily: "var(--font-mono)",
                  letterSpacing: "0.04em",
                }}
              >
                {req.section_ref}
              </span>
            )}
            {req.is_mandatory && (
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: "var(--danger)",
                  background: "var(--danger-tint)",
                  borderRadius: 999,
                  padding: "1px 6px",
                }}
              >
                Must have
              </span>
            )}
          </div>
          <p
            style={{
              fontSize: 15,
              color: "var(--ink)",
              lineHeight: 1.55,
              margin: 0,
            }}
          >
            {req.question_text}
          </p>
        </div>

        {/* Status + actions */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            flexBasis: "100%",
          }}
        >
          <span style={{ fontSize: 14, color: statusColor, fontWeight: 600 }}>
            {statusLabel}
          </span>
          {req.answer_status === "unanswered" && (
            <button
              className="btn primary"
              onClick={startAnswering}
              disabled={answering}
            >
              {answering ? "Writing…" : "Write a first draft for me"}
            </button>
          )}
          {(req.answer_status === "drafted" ||
            req.answer_status === "needs-review") &&
            req.ai_draft &&
            !hasGaps(req.ai_draft) &&
            !editing && (
              <button
                className="btn"
                onClick={() => approve()}
                disabled={saving}
              >
                Mark as done
              </button>
            )}
          {req.answer_status === "approved" && !editing && (
            <button className="btn ghost" onClick={unapprove} disabled={saving}>
              Not done yet
            </button>
          )}
        </div>
      </div>

      {/* Needs-review callout */}
      {req.answer_status === "needs-review" && req.confidence_reason && (
        <div
          style={{
            padding: "6px 10px",
            background: "var(--warn-tint)",
            border: "1px solid #fcd34d",
            borderRadius: "var(--r-sm)",
            fontSize: 14,
            color: "var(--warn)",
            marginBottom: 8,
            whiteSpace: "pre-line",
          }}
        >
          {req.confidence_reason}
        </div>
      )}

      {/* Compliance statement */}
      {req.ai_draft && !editing && (
        <div style={{ marginTop: 6 }}>
          <p
            style={{
              fontSize: 15,
              lineHeight: 1.65,
              color: "var(--ink-2)",
              margin: "0 0 8px",
              whiteSpace: "pre-wrap",
              background: "var(--surface-2)",
              padding: "10px 14px",
              borderRadius: "var(--r-sm)",
              border: "1px solid var(--border)",
            }}
          >
            {req.ai_draft}
          </p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              className="btn ghost"
              onClick={() => {
                setDraft(req.ai_draft ?? "");
                setEditing(true);
              }}
            >
              Edit
            </button>
            <button
              className="btn ghost"
              onClick={startAnswering}
              disabled={answering}
            >
              {answering ? "Regenerating…" : "Regenerate"}
            </button>
            {req.citations && req.citations.length > 0 && (
              <button
                className="btn ghost"
                onClick={() => setShowCitations((v) => !v)}
              >
                {showCitations
                  ? "Hide sources"
                  : `Sources (${req.citations.length})`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* No draft: the firm writes this one */}
      {!req.ai_draft && !editing && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => setEditing(true)}>
            Write it myself
          </button>
          {req.answer_status === "needs-review" && (
            <button
              className="btn ghost"
              onClick={startAnswering}
              disabled={answering}
            >
              {answering ? "Drafting…" : "Try again"}
            </button>
          )}
        </div>
      )}

      {/* Edit textarea */}
      {editing && (
        <div style={{ marginTop: 8 }}>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={6}
            style={{
              width: "100%",
              fontSize: 15,
              lineHeight: 1.6,
              padding: "8px 12px",
              border: "1.5px solid var(--accent)",
              borderRadius: "var(--r-sm)",
              background: "var(--bg)",
              color: "var(--ink)",
              resize: "vertical",
              boxSizing: "border-box",
            }}
          />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginTop: 6,
              flexWrap: "wrap",
            }}
          >
            <button
              className="btn"
              onClick={() => saveDraft(false)}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save draft"}
            </button>
            <button
              className="btn primary"
              onClick={() => saveDraft(true)}
              disabled={saving}
            >
              Save and mark done
            </button>
            {error && (
              <span
                role="alert"
                style={{ fontSize: 14, color: "var(--danger)" }}
              >
                {error}
              </span>
            )}
            <button className="btn ghost" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <span
              style={{
                fontSize: 14,
                color: "var(--muted)",
                marginLeft: "auto",
              }}
            >
              {wc} word{wc !== 1 ? "s" : ""}
            </span>
          </div>
        </div>
      )}

      {/* Citations */}
      {showCitations && req.citations && req.citations.length > 0 && (
        <div
          style={{
            marginTop: 10,
            borderTop: "1px solid var(--border)",
            paddingTop: 10,
          }}
        >
          {req.citations.map((c, i) => (
            <div
              key={i}
              style={{
                padding: "6px 0",
                borderBottom:
                  i < (req.citations?.length ?? 0) - 1
                    ? "1px solid var(--border)"
                    : "none",
              }}
            >
              <p
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  color: "var(--ink)",
                  margin: "0 0 2px",
                }}
              >
                {c.source_title}
              </p>
              <p
                style={{
                  fontSize: 14,
                  color: "var(--muted)",
                  margin: 0,
                  lineHeight: 1.5,
                }}
              >
                {c.excerpt}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Section ───────────────────────────────────────────────────────────────────

export function RequirementsSection({
  opportunityId,
  initialTotal,
  onApproval,
}: {
  opportunityId: string;
  initialTotal: number;
  onApproval?: () => void;
}) {
  const [requirements, setRequirements] = useState<OppQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [answeringAll, setAnsweringAll] = useState(false);
  const [answerProgress, setAnswerProgress] = useState<{
    answered: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    if (initialTotal > 0) loadRequirements();
  }, [initialTotal]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadRequirements() {
    setLoading(true);
    try {
      const res = await fetch(`/api/opportunities/${opportunityId}/questions`);
      const data = (await res.json()) as { questions: OppQuestion[] };
      setRequirements(
        (data.questions ?? [])
          .filter((q) => q.question_class === "requirement")
          .sort(byImportance),
      );
    } finally {
      setLoading(false);
    }
  }

  function updateReq(updated: OppQuestion) {
    setRequirements((prev) =>
      prev.map((r) => (r.id === updated.id ? updated : r)),
    );
  }

  async function draftAll() {
    const unanswered = requirements
      .filter((r) => r.answer_status === "unanswered")
      .map((r) => r.id);
    if (unanswered.length === 0) return;

    setAnsweringAll(true);
    setAnswerProgress({ answered: 0, total: unanswered.length });

    await draftAnswers(opportunityId, unanswered, setAnswerProgress);

    await loadRequirements();
    onApproval?.();
    setAnsweringAll(false);
    setAnswerProgress(null);
  }

  if (initialTotal === 0) return null;

  const approved = requirements.filter(
    (r) => r.answer_status === "approved",
  ).length;
  const drafted = requirements.filter(
    (r) => r.answer_status === "drafted" || r.answer_status === "needs-review",
  ).length;
  const unanswered = requirements.filter(
    (r) => r.answer_status === "unanswered",
  ).length;

  return (
    <div id="requirements">
      {/* Section header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 12,
          flexWrap: "wrap",
        }}
      >
        {unanswered > 1 && (
          <button
            className="btn primary"
            onClick={draftAll}
            disabled={answeringAll}
            style={{ flexShrink: 0 }}
          >
            {answeringAll
              ? `Drafting… (${answerProgress?.answered ?? 0}/${answerProgress?.total ?? unanswered})`
              : `Write first drafts for all ${unanswered}`}
          </button>
        )}
      </div>

      {/* Progress bar */}
      {requirements.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <div
            style={{
              display: "flex",
              gap: 4,
              height: 6,
              borderRadius: 99,
              overflow: "hidden",
              background: "var(--border)",
              marginBottom: 6,
            }}
          >
            {approved > 0 && (
              <div
                style={{
                  width: `${(approved / requirements.length) * 100}%`,
                  background: "var(--success)",
                  transition: "width 300ms",
                }}
              />
            )}
            {drafted > 0 && (
              <div
                style={{
                  width: `${(drafted / requirements.length) * 100}%`,
                  background: "var(--accent)",
                  transition: "width 300ms",
                }}
              />
            )}
          </div>
          <div
            style={{
              display: "flex",
              gap: 14,
              fontSize: 14,
              color: "var(--muted)",
            }}
          >
            <span style={{ color: "var(--success)" }}>✓ {approved} done</span>
            {drafted > 0 && (
              <span style={{ color: "var(--accent)" }}>{drafted} drafted</span>
            )}
            {unanswered > 0 && <span>{unanswered} not started</span>}
          </div>
        </div>
      )}

      {/* Cards */}
      {loading ? (
        <p style={{ fontSize: 15, color: "var(--muted)" }}>
          Loading requirements…
        </p>
      ) : requirements.length === 0 ? (
        <p style={{ fontSize: 15, color: "var(--muted)" }}>
          No requirements found.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {requirements.map((req) => (
            <RequirementCard
              key={req.id}
              req={req}
              opportunityId={opportunityId}
              onUpdate={updateReq}
              onAnswered={async () => {
                await loadRequirements();
                onApproval?.();
              }}
              onApproval={onApproval}
            />
          ))}
        </div>
      )}
    </div>
  );
}
