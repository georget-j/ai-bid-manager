"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { BuyerRoute } from "@/lib/buyer-sites";
import { PlanPrompt } from "@/components/PlanPrompt";
import { draftAnswers } from "@/lib/draft-answers-client";
import { AnswerText } from "@/components/AnswerText";
import { byImportance, lengthNote, limitText } from "@/lib/answer-limits";
import { hasGaps } from "@/lib/opportunity-answers";
import type { PastAnswer } from "@/lib/past-answers";
import { ConflictNotice, saveAnswer } from "./save-answer";
import { presetSectionFor } from "@/lib/response-preset";

interface OppQuestion {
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

/** What is left to do on a question, in the words a roofer sees. */
const STATUS_TEXT: Record<string, { label: string; color: string }> = {
  approved: { label: "Done", color: "var(--muted)" },
  drafted: { label: "Check the draft", color: "var(--info)" },
  "needs-review": { label: "Needs you", color: "var(--danger)" },
  unanswered: { label: "Not started", color: "var(--ink-2)" },
};

// ── Per-question card ─────────────────────────────────────────────────────────

function QuestionCard({
  q,
  opportunityId,
  onUpdate,
  onAnswered,
  onApproval,
  onReopened,
  streamingText,
  roofing,
  past,
  onStopSuggesting,
}: {
  q: OppQuestion;
  opportunityId: string;
  onUpdate: (updated: OppQuestion) => void;
  onAnswered: () => Promise<void>;
  onApproval?: () => void;
  onReopened?: () => void;
  streamingText?: string;
  roofing: boolean;
  /** Finished answers to much the same question on other bids. */
  past: PastAnswer[];
  onStopSuggesting: (id: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(q.ai_draft ?? "");
  const [saving, setSaving] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCitations, setShowCitations] = useState(false);
  const [conflict, setConflict] = useState<{
    theirs: OppQuestion;
    change: { ai_draft?: string; answer_status: string };
  } | null>(null);

  // Keep draft in sync if parent updates (render-time state adjust — the
  // documented "adjust state when props change" pattern; skipped while editing)
  const [prevSync, setPrevSync] = useState({ ai_draft: q.ai_draft, editing });
  if (prevSync.ai_draft !== q.ai_draft || prevSync.editing !== editing) {
    setPrevSync({ ai_draft: q.ai_draft, editing });
    if (!editing) setDraft(q.ai_draft ?? "");
  }

  async function answerSingle() {
    setAnswering(true);
    try {
      await draftAnswers(opportunityId, [q.id]);
      await onAnswered();
    } finally {
      setAnswering(false);
    }
  }

  /** `over` is the version being replaced, when it isn't the one on screen. */
  async function save(
    change: { ai_draft?: string; answer_status: string },
    over: OppQuestion = q,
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

  async function saveDraft(done = false) {
    const change = {
      ai_draft: draft,
      answer_status: done ? "approved" : "drafted",
    };
    if (!(await save(change))) return;
    setEditing(false);
    if (done) onApproval?.();
  }

  async function markDone() {
    if (await save({ answer_status: "approved" })) onApproval?.();
  }

  async function unapprove() {
    if (await save({ answer_status: "drafted" })) onReopened?.();
  }

  async function keepMine() {
    if (!conflict) return;
    const { change, theirs } = conflict;
    if (!(await save(change, theirs))) return;
    setEditing(false);
    if (change.answer_status === "approved") onApproval?.();
  }

  function keepTheirs() {
    if (!conflict) return;
    onUpdate(conflict.theirs);
    setConflict(null);
    setEditing(false);
  }

  const guide = roofing ? presetSectionFor(q.question_text) : null;

  const isStreaming = !!streamingText && q.answer_status === "unanswered";
  const displayText = isStreaming ? streamingText : q.ai_draft;
  const length = lengthNote(editing ? draft : (displayText ?? ""), q);
  const limit = limitText(q);

  const borderColor =
    q.answer_status === "approved"
      ? "var(--success)"
      : q.answer_status === "needs-review"
        ? "var(--warn)"
        : q.answer_status === "drafted"
          ? "var(--accent)"
          : "var(--border)";

  return (
    <div
      className="card"
      style={{ padding: "14px 18px", borderLeft: `3px solid ${borderColor}` }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          marginBottom: 8,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              gap: 6,
              alignItems: "center",
              flexWrap: "wrap",
              marginBottom: 4,
            }}
          >
            {q.source_document && (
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
                {q.source_document}
              </span>
            )}
            {q.section_ref && (
              <span
                style={{
                  fontSize: 13,
                  color: "var(--muted)",
                  fontFamily: "var(--font-mono)",
                  letterSpacing: "0.04em",
                }}
              >
                {q.section_ref}
              </span>
            )}
            {q.weighting && (
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                Worth {q.weighting}
              </span>
            )}
            {limit && (
              <span style={{ fontSize: 13, color: "var(--muted)" }}>
                Up to {limit}
              </span>
            )}
            {q.is_mandatory && (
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
                Must answer
              </span>
            )}
            {q.confidence_level === "low" &&
              q.answer_status !== "unanswered" &&
              q.answer_status !== "approved" && (
                <span className="badge warn">Check this one carefully</span>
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
            {q.question_text}
          </p>
        </div>
      </div>

      {/* Needs-review callout */}
      {q.answer_status === "needs-review" && q.confidence_reason && (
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
          {q.confidence_reason}
        </div>
      )}

      {guide && q.answer_status !== "approved" && (
        <details style={{ fontSize: 14, marginBottom: 8 }}>
          <summary style={{ cursor: "pointer", color: "var(--muted)" }}>
            What a good answer covers
          </summary>
          <ul
            style={{
              margin: "6px 0 0",
              paddingLeft: 18,
              listStyle: "disc",
              lineHeight: 1.6,
              color: "var(--ink-2)",
            }}
          >
            {guide.cover.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </details>
      )}

      {q.answer_status !== "approved" &&
        !editing &&
        past.map((p) => (
          <details key={p.id} style={{ fontSize: 14, marginBottom: 8 }}>
            <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
              You answered something like this for {p.bid} (
              {new Date(p.finished_at).toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
              })}
              )
            </summary>
            <p style={{ color: "var(--muted)", margin: "8px 0" }}>
              They asked: {p.question}
            </p>
            <div
              style={{
                fontSize: 15,
                lineHeight: 1.65,
                color: "var(--ink-2)",
                padding: "10px 14px",
                border: "1px solid var(--border)",
                borderRadius: "var(--r-sm)",
              }}
            >
              <AnswerText text={p.answer} />
            </div>
            <div
              style={{
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                marginTop: 8,
              }}
            >
              <button
                className="btn"
                onClick={() => {
                  setDraft(p.answer);
                  setEditing(true);
                }}
              >
                Start from this answer
              </button>
              <button
                className="btn ghost"
                onClick={async () => {
                  if (!(await onStopSuggesting(p.id)))
                    setError("That didn't save. Try again.");
                }}
              >
                Don&apos;t suggest it again
              </button>
            </div>
          </details>
        ))}

      {/* Streaming preview */}
      {isStreaming && (
        <p
          style={{
            fontSize: 15,
            color: "var(--muted)",
            lineHeight: 1.65,
            margin: "4px 0 8px",
            fontStyle: "italic",
          }}
        >
          {streamingText}
          <span className="cursor-blink">▌</span>
        </p>
      )}

      {/* Answer display */}
      {displayText && !editing && !isStreaming && (
        <div style={{ marginTop: 4 }}>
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
            <AnswerText text={displayText} />
          </div>
          <div
            style={{
              display: "flex",
              gap: 6,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <button
              className="btn ghost"
              onClick={() => {
                setDraft(q.ai_draft ?? "");
                setEditing(true);
              }}
            >
              Edit
            </button>
            <button
              className="btn ghost"
              onClick={answerSingle}
              disabled={answering}
            >
              {answering ? "Writing…" : "Write it again"}
            </button>
            {q.citations && q.citations.length > 0 && (
              <button
                className="btn ghost"
                onClick={() => setShowCitations((v) => !v)}
              >
                {showCitations
                  ? "Hide sources"
                  : `Sources (${q.citations.length})`}
              </button>
            )}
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

      {(q.answer_status === "drafted" || q.answer_status === "needs-review") &&
        q.ai_draft &&
        !editing &&
        (hasGaps(q.ai_draft) ? (
          <p style={{ fontSize: 15, color: "var(--danger)", marginTop: 12 }}>
            Press Edit and fill in the parts marked [ADD: …]. Then you can mark
            this as done.
          </p>
        ) : (
          <button
            className="btn primary"
            onClick={markDone}
            disabled={saving}
            style={{ marginTop: 12 }}
          >
            {saving ? "Saving…" : "This is right, mark as done"}
          </button>
        ))}
      {q.answer_status === "approved" && !editing && (
        <button
          className="btn ghost"
          onClick={unapprove}
          disabled={saving}
          style={{ marginTop: 8 }}
        >
          Not done yet
        </button>
      )}

      {/* Unanswered CTA */}
      {q.answer_status === "unanswered" && !isStreaming && (
        <button
          className="btn primary"
          onClick={answerSingle}
          disabled={answering}
          style={{ marginTop: 4, marginRight: 8, marginBottom: 8 }}
        >
          {answering ? "Writing a draft…" : "Write a first draft for me"}
        </button>
      )}

      {/* No draft: the firm writes this one */}
      {!q.ai_draft && !editing && !isStreaming && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => setEditing(true)}>
            Write it myself
          </button>
          {q.answer_status === "needs-review" && (
            <button
              className="btn ghost"
              onClick={answerSingle}
              disabled={answering}
            >
              {answering ? "Writing…" : "Try again"}
            </button>
          )}
        </div>
      )}

      {/* Edit mode */}
      {editing && (
        <div style={{ marginTop: 8 }}>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={8}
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
          <p style={{ fontSize: 14, color: "var(--muted)", margin: "4px 0" }}>
            Start a line with ### for a heading or - for a list. Put ** around
            words to make them bold.
          </p>
          <div
            style={{
              display: "flex",
              gap: 8,
              marginTop: 6,
              alignItems: "center",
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

      {error && !editing && (
        <p role="alert" style={{ fontSize: 14, color: "var(--danger)" }}>
          {error}
        </p>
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
      {showCitations && q.citations && q.citations.length > 0 && (
        <div
          style={{
            marginTop: 10,
            borderTop: "1px solid var(--border)",
            paddingTop: 10,
          }}
        >
          {q.citations.map((c, i) => (
            <div
              key={i}
              style={{
                padding: "6px 0",
                borderBottom:
                  i < (q.citations?.length ?? 0) - 1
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

export function QuestionsSection({
  opportunityId,
  initialTotal,
  onApproval,
  roofing,
}: {
  opportunityId: string;
  initialTotal: number;
  onApproval?: () => void;
  roofing: boolean;
}) {
  const [questions, setQuestions] = useState<OppQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  /** The question on screen, or null for the list of them. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [answeringAll, setAnsweringAll] = useState(false);
  const [answerProgress, setAnswerProgress] = useState<{
    answered: number;
    total: number;
  } | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [past, setPast] = useState<Record<string, PastAnswer[]>>({});

  useEffect(() => {
    if (initialTotal > 0) loadQuestions();
  }, [initialTotal]); // eslint-disable-line react-hooks/exhaustive-deps

  // Looked up once. The page works the same without them, so a failure is quiet.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/opportunities/${opportunityId}/past-answers`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: { matches: Record<string, PastAnswer[]> }) => {
        if (!cancelled) setPast(data.matches);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [opportunityId]);

  async function stopSuggesting(id: string): Promise<boolean> {
    const res = await fetch(
      `/api/opportunities/${opportunityId}/past-answers`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stop: id }),
      },
    ).catch(() => null);
    if (!res?.ok) return false;
    setPast((all) =>
      Object.fromEntries(
        Object.entries(all).map(([q, list]) => [
          q,
          list.filter((p) => p.id !== id),
        ]),
      ),
    );
    return true;
  }

  async function loadQuestions() {
    setLoading(true);
    try {
      const res = await fetch(`/api/opportunities/${opportunityId}/questions`);
      const data = (await res.json()) as { questions: OppQuestion[] };
      setQuestions(
        (data.questions ?? [])
          .filter((q) => q.question_class === "question")
          .sort(byImportance),
      );
    } finally {
      setLoading(false);
    }
  }

  function updateQ(updated: OppQuestion) {
    setQuestions((prev) =>
      prev.map((q) => (q.id === updated.id ? updated : q)),
    );
  }

  async function answerAll() {
    const unanswered = questions
      .filter((q) => q.answer_status === "unanswered")
      .map((q) => q.id);
    if (unanswered.length === 0) return;

    setAnsweringAll(true);
    setAnswerProgress({ answered: 0, total: unanswered.length });

    await draftAnswers(opportunityId, unanswered, setAnswerProgress);

    // Single reload after all questions are answered
    await loadQuestions();
    onApproval?.();
    setAnsweringAll(false);
    setAnswerProgress(null);
  }

  async function approveAllHighConfidence() {
    setApprovingAll(true);
    const toApprove = questions.filter(
      (q) => q.answer_status === "drafted" && q.confidence_level === "high",
    );
    await Promise.allSettled(
      toApprove.map(async (q) => {
        const result = await saveAnswer(opportunityId, q, {
          answer_status: "approved",
        });
        if (result.ok) updateQ(result.question);
        // Changed by someone else: show theirs, and leave it for a person.
        else if (result.conflict) updateQ(result.conflict);
      }),
    );
    setApprovingAll(false);
    onApproval?.();
  }

  if (initialTotal === 0) return null;

  const approved = questions.filter(
    (q) => q.answer_status === "approved",
  ).length;
  const unanswered = questions.filter(
    (q) => q.answer_status === "unanswered",
  ).length;
  const highConfDrafted = questions.filter(
    (q) => q.answer_status === "drafted" && q.confidence_level === "high",
  ).length;

  const openIndex = questions.findIndex((q) => q.id === openId);
  const open = questions[openIndex];

  /** The next question that isn't done, going round to the start. */
  function nextToDo(from: number): OppQuestion | undefined {
    return [...questions.slice(from + 1), ...questions.slice(0, from)].find(
      (q) => q.answer_status !== "approved",
    );
  }

  function show(id: string | null) {
    setOpenId(id);
    document.getElementById("questions")?.scrollIntoView();
  }

  const progress = (
    <div>
      <div style={{ fontSize: 15, color: "var(--muted)" }}>
        {approved} of {questions.length} done
      </div>
      <div className="steps-line" aria-hidden>
        <div
          style={{ width: `${(approved / (questions.length || 1)) * 100}%` }}
        />
      </div>
    </div>
  );

  if (open) {
    const next = nextToDo(openIndex);
    return (
      <div id="questions" style={{ scrollMarginTop: 70 }}>
        <button
          className="btn ghost"
          onClick={() => show(null)}
          style={{ marginBottom: 8 }}
        >
          ← All questions
        </button>
        {progress}
        <p style={{ fontSize: 15, color: "var(--muted)", margin: "0 0 8px" }}>
          Question {openIndex + 1} of {questions.length}
        </p>
        <QuestionCard
          key={open.id}
          q={open}
          opportunityId={opportunityId}
          onUpdate={updateQ}
          onAnswered={async () => {
            await loadQuestions();
            onApproval?.();
          }}
          onApproval={() => {
            onApproval?.();
            show(next?.id ?? null);
          }}
          onReopened={onApproval}
          roofing={roofing}
          past={past[open.id] ?? []}
          onStopSuggesting={stopSuggesting}
        />
        {next && (
          <button
            className="btn"
            onClick={() => show(next.id)}
            style={{ marginTop: 12 }}
          >
            {open.answer_status === "approved"
              ? "Next question"
              : "Skip for now"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div id="questions" style={{ scrollMarginTop: 70 }}>
      {/* Section header */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {highConfDrafted > 0 && (
            <button
              className="btn ghost"
              onClick={approveAllHighConfidence}
              disabled={approvingAll}
            >
              {approvingAll
                ? "Saving…"
                : `Mark the ${highConfDrafted} strongest as done`}
            </button>
          )}
          {unanswered > 1 && (
            <button
              className="btn primary"
              onClick={answerAll}
              disabled={answeringAll}
            >
              {answeringAll
                ? `Drafting… (${answerProgress?.answered ?? 0}/${answerProgress?.total ?? unanswered})`
                : `Write first drafts for all ${unanswered}`}
            </button>
          )}
        </div>
      </div>

      {loading && questions.length === 0 ? (
        <p style={{ fontSize: 15, color: "var(--muted)" }}>
          Loading questions…
        </p>
      ) : (
        <>
          {progress}
          <div className="card" style={{ overflow: "hidden" }}>
            {questions.map((q) => {
              const status =
                STATUS_TEXT[q.answer_status] ?? STATUS_TEXT.unanswered;
              return (
                <button
                  key={q.id}
                  className="row-link"
                  onClick={() => show(q.id)}
                >
                  <span className="row-main">
                    <span className="clamp-2">{q.question_text}</span>
                    {q.weighting && (
                      <span className="row-meta" style={{ display: "block" }}>
                        Worth {q.weighting}
                      </span>
                    )}
                  </span>
                  <span className="row-side" style={{ color: status.color }}>
                    {status.label}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ── Export section ────────────────────────────────────────────────────────────

export function ExportSection({
  opportunityId,
  requirements,
  questions,
  approvalKey,
  locked,
  route,
  sourceUrl,
  own,
}: {
  opportunityId: string;
  requirements: number;
  questions: number;
  approvalKey: number;
  /** True until the company has a plan. */
  locked: boolean;
  /** Where the buyer takes responses. */
  route: BuyerRoute | null;
  /** The notice, for when it doesn't say where. */
  sourceUrl: string | null;
  /** The firm added this job itself, so there is no site to send it through. */
  own: boolean;
}) {
  const sendLink = route?.kind === "email" ? null : (route?.link ?? sourceUrl);
  const [reqApproved, setReqApproved] = useState(0);
  const [qApproved, setQApproved] = useState(0);
  const [mandatoryUnapproved, setMandatoryUnapproved] = useState<string[]>([]);
  const [howToSubmit, setHowToSubmit] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (requirements + questions === 0) return;
    fetch(`/api/opportunities/${opportunityId}/questions`)
      .then((r) => r.json())
      .then((data: { questions: OppQuestion[] }) => {
        const all = data.questions ?? [];
        setReqApproved(
          all.filter(
            (q) =>
              q.question_class === "requirement" &&
              q.answer_status === "approved",
          ).length,
        );
        setQApproved(
          all.filter(
            (q) =>
              q.question_class === "question" && q.answer_status === "approved",
          ).length,
        );
        setHowToSubmit(
          all
            .filter((q) => q.question_class === "guidance")
            .map((q) => q.question_text),
        );
        setMandatoryUnapproved(
          all
            .filter(
              (q) =>
                q.is_mandatory &&
                q.question_class !== "guidance" &&
                q.answer_status !== "approved",
            )
            .map((q) =>
              q.question_text.length > 80
                ? q.question_text.slice(0, 80) + "…"
                : q.question_text,
            ),
        );
        setLoaded(true);
      })
      .catch(() => {});
  }, [opportunityId, requirements, questions, approvalKey]);

  if (requirements + questions === 0) return null;

  return (
    <div
      id="export"
      className="card card-pad"
      style={{ background: "var(--surface-2)" }}
    >
      <h2
        style={{
          fontSize: 16,
          fontWeight: 700,
          color: "var(--ink)",
          margin: "0 0 6px",
        }}
      >
        Download and send
      </h2>

      {loaded && (
        <div style={{ marginBottom: 14 }}>
          <div
            style={{
              display: "flex",
              gap: 16,
              flexWrap: "wrap",
              marginBottom: 8,
            }}
          >
            {requirements > 0 && (
              <span style={{ fontSize: 15, color: "var(--ink-2)" }}>
                Requirements:{" "}
                <strong style={{ color: "var(--success)" }}>
                  {reqApproved}/{requirements}
                </strong>{" "}
                done
              </span>
            )}
            {questions > 0 && (
              <span style={{ fontSize: 15, color: "var(--ink-2)" }}>
                Questions:{" "}
                <strong style={{ color: "var(--success)" }}>
                  {qApproved}/{questions}
                </strong>{" "}
                done
              </span>
            )}
          </div>

          {mandatoryUnapproved.length > 0 && (
            <div
              style={{
                padding: "10px 14px",
                background: "var(--warn-tint)",
                border: "1px solid #fcd34d",
                borderRadius: "var(--r-sm)",
                marginBottom: 14,
              }}
            >
              <p
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  color: "var(--warn)",
                  margin: "0 0 6px",
                }}
              >
                ⚠ {mandatoryUnapproved.length} must-have item
                {mandatoryUnapproved.length !== 1 ? "s" : ""} not done yet.
                Finish {mandatoryUnapproved.length !== 1 ? "these" : "this"} to
                download your response:
              </p>
              <ul style={{ margin: 0, padding: "0 0 0 16px" }}>
                {mandatoryUnapproved.map((t, i) => (
                  <li
                    key={i}
                    style={{
                      fontSize: 14,
                      color: "var(--warn)",
                      marginBottom: 2,
                    }}
                  >
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {howToSubmit.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <p style={{ fontSize: 14, fontWeight: 600, margin: "0 0 6px" }}>
            The buyer&apos;s instructions
          </p>
          <ul style={{ margin: 0, padding: "0 0 0 16px" }}>
            {howToSubmit.map((t, i) => (
              <li
                key={i}
                style={{
                  fontSize: 14,
                  color: "var(--ink-2)",
                  marginBottom: 2,
                }}
              >
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}

      {locked ? (
        <PlanPrompt
          what="download your response as a Word document"
          returnTo={`/opportunities/${opportunityId}/rfp`}
        />
      ) : (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {mandatoryUnapproved.length > 0 ? (
              <span
                className="btn primary"
                aria-disabled="true"
                title="Finish the must-have items first"
                style={{
                  opacity: 0.5,
                  cursor: "not-allowed",
                  pointerEvents: "none",
                }}
              >
                Download to send
              </span>
            ) : (
              <a
                href={`/api/opportunities/${opportunityId}/export-response?mode=approved`}
                className="btn primary"
              >
                Download to send
              </a>
            )}
            <a
              href={`/api/opportunities/${opportunityId}/export-response`}
              className="btn"
            >
              Download a working copy
            </a>
          </div>
          <p
            style={{
              fontSize: 14,
              color: "var(--muted)",
              marginTop: 10,
            }}
          >
            Only answers marked as done go in the document to send. The working
            copy has your drafts and notes in it too.
          </p>
        </>
      )}
      <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "14px 0 0" }}>
        {own
          ? "Send it to them the way they asked."
          : route?.kind === "email"
            ? `Email it to ${route.email}, unless the documents say otherwise.`
            : route?.kind === "site"
              ? `You send it on ${route.name}, from your own account.`
              : route?.note
                ? "Send it the way the buyer's notice says."
                : "You send it on the buyer's own site."}{" "}
        {sendLink && (
          <>
            <a
              href={sendLink}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "var(--accent)" }}
            >
              Go there now ↗
            </a>{" "}
          </>
        )}
        Then mark it as sent in{" "}
        <Link href="/pipeline" style={{ color: "var(--accent)" }}>
          My bids
        </Link>
        .
      </p>
    </div>
  );
}
