"use client";

import { useState, useEffect } from "react";
import { AnswerText } from "@/components/AnswerText";
import { byImportance, lengthNote, limitText } from "@/lib/answer-limits";
import { draftAnswers } from "@/lib/draft-answers-client";
import { hasGaps } from "@/lib/opportunity-answers";
import { ConflictNotice, OverLimitNotice, saveAnswer } from "./save-answer";
import { canWriteAgain, DraftAll } from "./DraftAll";
import { GapForm, hasUnsavedGaps } from "./GapForm";
import { useAnswerDraft } from "./use-answer-draft";
import { SentBackNote, SignOff } from "./SignOff";
import {
  nameOf,
  needsSignOff,
  teamStatus,
  type BidTeam,
  type TeamFields,
} from "@/lib/bid-team";
import { readUnsaved } from "@/lib/unsaved-answers";

interface OppQuestion extends TeamFields {
  id: string;
  question_text: string;
  section_ref: string | null;
  source_document: string | null;
  question_class: string;
  word_limit: number | null;
  page_limit?: number | null;
  char_limit?: number | null;
  weighting?: string | null;
  updated_at: string;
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

function statusOf(req: OppQuestion): { label: string; color: string } {
  switch (req.answer_status) {
    case "approved":
      return { label: "✓ Done", color: "var(--success)" };
    case "drafted":
      return { label: "Check the draft", color: "var(--warn)" };
    case "needs-review":
      return { label: "Needs you", color: "var(--warn)" };
    default:
      return { label: "Not started", color: "var(--muted)" };
  }
}

// ── Per-requirement card ──────────────────────────────────────────────────────

function RequirementCard({
  req,
  opportunityId,
  onUpdate,
  onAnswered,
  onApproval,
  onDone,
  onClose,
  team,
}: {
  req: OppQuestion;
  team: BidTeam | null;
  opportunityId: string;
  onUpdate: (updated: OppQuestion) => void;
  onAnswered: () => Promise<void>;
  onApproval?: () => void;
  /** Marked as done, so the next one can open. */
  onDone: () => void;
  onClose: () => void;
}) {
  const { editing, draft, editedFrom, restored, type, edit, stop } =
    useAnswerDraft(req);
  /** Marking it as done waits for a yes when it is over the buyer's limit. */
  const [askLength, setAskLength] = useState(false);
  const [saving, setSaving] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCitations, setShowCitations] = useState(false);
  const [conflict, setConflict] = useState<{
    theirs: OppQuestion;
    change: { ai_draft?: string; answer_status: string };
  } | null>(null);

  async function startAnswering() {
    setAnswering(true);
    try {
      await draftAnswers(opportunityId, [req.id]);
      await onAnswered();
    } finally {
      setAnswering(false);
    }
  }

  /** `over` is the version being replaced, when it isn't the one on screen. */
  async function save(
    change: { ai_draft?: string; answer_status: string },
    over: OppQuestion = req,
  ): Promise<boolean> {
    setSaving(true);
    setError(null);
    const result = await saveAnswer(opportunityId, over, change);
    setSaving(false);
    if (result.ok) {
      setConflict(null);
      onUpdate(result.question);
      return true;
    }
    if (result.conflict) setConflict({ theirs: result.conflict, change });
    else setError(result.error);
    return false;
  }

  async function saveDraft(done = false, anyLength = false) {
    if (done && length.over && !anyLength) return setAskLength(true);
    setAskLength(false);
    const change = {
      ai_draft: draft,
      answer_status: done ? "approved" : "drafted",
    };
    // Checked against the version they started from, so theirs never replaces a
    // colleague's without asking.
    const from = { ...req, updated_at: editedFrom };
    if (!(await save(change, from))) return;
    stop();
    if (done) finish();
    else onApproval?.();
  }

  function finish() {
    onApproval?.();
    onDone();
  }

  async function markDone(anyLength = false) {
    if (length.over && !anyLength) return setAskLength(true);
    setAskLength(false);
    if (await save({ answer_status: "approved" })) finish();
  }

  async function fillIn(text: string): Promise<boolean> {
    const saved = await save({
      ai_draft: text,
      // "drafted" even with gaps left, so it isn't written again over theirs.
      answer_status: "drafted",
    });
    if (saved) onApproval?.();
    return saved;
  }

  async function unapprove() {
    if (await save({ answer_status: "drafted" })) onApproval?.();
  }

  async function keepMine() {
    if (!conflict) return;
    const { change, theirs } = conflict;
    if (!(await save(change, theirs))) return;
    stop();
    if (change.answer_status === "approved") finish();
  }

  function keepTheirs() {
    if (!conflict) return;
    onUpdate(conflict.theirs);
    setConflict(null);
    stop();
  }

  const status = teamStatus(req, team) ?? statusOf(req);

  const length = lengthNote(editing ? draft : (req.ai_draft ?? ""), req);
  const limit = limitText(req);

  return (
    <div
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
            {!editing && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                title="Close"
                onClick={onClose}
                style={{ marginLeft: "auto" }}
              >
                ✕
              </button>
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
          <span style={{ fontSize: 14, color: status.color, fontWeight: 600 }}>
            {status.label}
          </span>
          {req.answer_status === "unanswered" && !editing && (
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
                onClick={() => markDone()}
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

      <SentBackNote q={req} />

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
          <div
            style={{
              fontSize: 15,
              lineHeight: 1.65,
              color: "var(--ink-2)",
              margin: "0 0 8px",
              background: "var(--surface-2)",
              padding: "10px 14px",
              borderRadius: "var(--r-sm)",
              border: "1px solid var(--border)",
            }}
          >
            <AnswerText text={req.ai_draft} />
          </div>
          {hasGaps(req.ai_draft) && (
            <GapForm
              questionId={req.id}
              text={req.ai_draft}
              version={req.updated_at}
              saving={saving}
              onFill={fillIn}
            />
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              className="btn ghost"
              onClick={() => {
                edit(req.ai_draft ?? "");
              }}
            >
              Edit
            </button>
            <button
              className="btn ghost"
              onClick={startAnswering}
              disabled={answering}
            >
              {answering ? "Writing…" : "Write it again"}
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
          <button className="btn" onClick={() => edit(req.ai_draft ?? "")}>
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
          {restored && (
            <p
              role="status"
              style={{ fontSize: 14, color: "var(--warn)", margin: "0 0 6px" }}
            >
              We kept what you typed last time. It isn&apos;t saved yet.
            </p>
          )}
          <textarea
            aria-label="Your answer"
            value={draft}
            onChange={(e) => type(e.target.value)}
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
            <button className="btn ghost" onClick={stop}>
              Cancel
            </button>
            <span
              style={{
                fontSize: 14,
                color: length.over ? "var(--danger)" : "var(--muted)",
                marginLeft: "auto",
                fontWeight: length.over ? 600 : 400,
              }}
            >
              {length.text}
            </span>
          </div>
        </div>
      )}

      {!editing && (
        <SignOff
          q={req}
          team={team}
          opportunityId={opportunityId}
          onUpdate={onUpdate}
          onChecked={finish}
        />
      )}

      {error && !editing && (
        <p role="alert" style={{ fontSize: 14, color: "var(--danger)" }}>
          {error}
        </p>
      )}

      {askLength && length.over && (
        <OverLimitNotice
          limit={limit}
          saving={saving}
          onShorten={() => {
            setAskLength(false);
            if (!editing) edit(req.ai_draft ?? "");
          }}
          onSend={() => (editing ? saveDraft(true, true) : markDone(true))}
        />
      )}

      {conflict && (
        <ConflictNotice
          theirs={conflict.theirs}
          hasMine={conflict.change.ai_draft !== undefined}
          saving={saving}
          onKeepTheirs={keepTheirs}
          onKeepMine={keepMine}
        />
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
  hasProof,
  detailsAt,
  team,
  shareKey,
}: {
  opportunityId: string;
  initialTotal: number;
  onApproval?: () => void;
  /** False when there's little to write a draft from yet. */
  hasProof: boolean;
  /** When the firm last added something its answers are written from. */
  detailsAt: string | null;
  team: BidTeam | null;
  /** Changes when questions are shared out, so the names are read again. */
  shareKey: number;
}) {
  const [requirements, setRequirements] = useState<OppQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  /** Several can be open at once. */
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [answeringAll, setAnsweringAll] = useState(false);
  const [answerProgress, setAnswerProgress] = useState<{
    answered: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    if (initialTotal > 0) loadRequirements();
  }, [initialTotal, shareKey]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const close = (id: string) =>
    setOpenIds((ids) => ids.filter((open) => open !== id));

  /** The person checking goes on to the next one waiting for them. */
  const checking = team?.checker === team?.me ? team?.checker : null;
  const isToDo = (r: OppQuestion) =>
    checking && requirements.some((x) => needsSignOff(x, checking))
      ? needsSignOff(r, checking)
      : r.answer_status !== "approved";

  /** Shuts this one and opens the next that isn't done. */
  function openNext(id: string) {
    const at = requirements.findIndex((r) => r.id === id);
    const next = [
      ...requirements.slice(at + 1),
      ...requirements.slice(0, at),
    ].find(isToDo);
    setOpenIds((ids) => [
      ...ids.filter((open) => open !== id && open !== next?.id),
      ...(next ? [next.id] : []),
    ]);
  }

  async function draftAll(rows: OppQuestion[]) {
    if (rows.length === 0) return;

    setAnsweringAll(true);
    setAnswerProgress({ answered: 0, total: rows.length });

    await draftAnswers(
      opportunityId,
      rows.map((r) => r.id),
      setAnswerProgress,
    );

    await loadRequirements();
    onApproval?.();
    setAnsweringAll(false);
    setAnswerProgress(null);
  }

  if (initialTotal === 0) return null;

  const approved = requirements.filter(
    (r) => r.answer_status === "approved",
  ).length;
  const unanswered = requirements.filter(
    (r) => r.answer_status === "unanswered",
  );
  const again = requirements.filter((q) => canWriteAgain(q, detailsAt));

  // Done ones fold away. An open one stays where it is until it's shut.
  const finished = requirements.filter(
    (r) =>
      r.answer_status === "approved" &&
      !needsSignOff(r, checking) &&
      !openIds.includes(r.id),
  );
  const toDo = requirements.filter((r) => !finished.includes(r));

  function renderRow(req: OppQuestion) {
    if (openIds.includes(req.id)) {
      return (
        <div key={req.id} style={{ borderTop: "1px solid var(--border)" }}>
          <RequirementCard
            req={req}
            team={team}
            opportunityId={opportunityId}
            onUpdate={updateReq}
            onAnswered={async () => {
              await loadRequirements();
              onApproval?.();
            }}
            onApproval={onApproval}
            onDone={() => openNext(req.id)}
            onClose={() => close(req.id)}
          />
        </div>
      );
    }
    const status =
      readUnsaved(req.id) || hasUnsavedGaps(req.id)
        ? { label: "Not saved yet", color: "var(--danger)" }
        : (teamStatus(req, team) ?? statusOf(req));
    const writer = nameOf(team, req.assigned_to);
    return (
      <button
        key={req.id}
        className="row-link"
        aria-expanded={false}
        onClick={() => setOpenIds((ids) => [...ids, req.id])}
      >
        <span className="row-main">
          <span className="clamp-2">{req.question_text}</span>
          {writer && (
            <span className="row-meta" style={{ display: "block" }}>
              For {writer}
            </span>
          )}
        </span>
        <span className="row-side" style={{ color: status.color }}>
          {status.label}
        </span>
      </button>
    );
  }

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
        <DraftAll
          unanswered={unanswered}
          again={hasProof ? again : []}
          primary={hasProof}
          progress={answeringAll ? answerProgress : null}
          onDraft={draftAll}
        />
      </div>

      {/* Progress bar */}
      {requirements.length > 0 && (
        <div>
          <div style={{ fontSize: 15, color: "var(--muted)" }}>
            {approved} of {requirements.length} done
          </div>
          <div className="steps-line" aria-hidden>
            <div
              style={{ width: `${(approved / requirements.length) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* Cards */}
      {loading && requirements.length === 0 ? (
        <p style={{ fontSize: 15, color: "var(--muted)" }}>
          Loading requirements…
        </p>
      ) : requirements.length === 0 ? (
        <p style={{ fontSize: 15, color: "var(--muted)" }}>
          No requirements found.
        </p>
      ) : (
        <>
          {toDo.length > 0 && (
            <div className="card" style={{ overflow: "hidden" }}>
              {toDo.map(renderRow)}
            </div>
          )}
          {finished.length > 0 && (
            <details style={{ marginTop: toDo.length > 0 ? 12 : 0 }}>
              <summary
                style={{
                  cursor: "pointer",
                  fontSize: 15,
                  color: "var(--accent)",
                }}
              >
                Already answered ({finished.length})
              </summary>
              <div
                className="card"
                style={{ overflow: "hidden", marginTop: 8 }}
              >
                {finished.map(renderRow)}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
