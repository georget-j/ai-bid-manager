"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { BuyerRoute } from "@/lib/buyer-sites";
import { PlanPrompt } from "@/components/PlanPrompt";
import { draftAnswers } from "@/lib/draft-answers-client";
import { AnswerText } from "@/components/AnswerText";
import { byImportance, lengthNote, limitText } from "@/lib/answer-limits";
import { dropRepeatedInstructions } from "@/lib/opportunity-questions";
import { hasGaps } from "@/lib/opportunity-answers";
import type { PastAnswer } from "@/lib/past-answers";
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
import { presetSectionFor } from "@/lib/response-preset";
import { checkBeforeSending, type SendCheck } from "@/lib/send-check";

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

/** What is left to do on a question, in the words a roofer sees. */
const STATUS_TEXT: Record<string, { label: string; color: string }> = {
  approved: { label: "Done", color: "var(--muted)" },
  drafted: { label: "Check the draft", color: "var(--info)" },
  "needs-review": { label: "Needs you", color: "var(--danger)" },
  unanswered: { label: "Not started", color: "var(--ink-2)" },
};

/** They typed something here and left without saving. */
const NOT_SAVED = { label: "Not saved yet", color: "var(--danger)" };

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
  team,
}: {
  q: OppQuestion;
  team: BidTeam | null;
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
  const { editing, draft, editedFrom, restored, type, edit, stop } =
    useAnswerDraft(q);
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

  async function saveDraft(done = false, anyLength = false) {
    if (done && length.over && !anyLength) return setAskLength(true);
    setAskLength(false);
    const change = {
      ai_draft: draft,
      answer_status: done ? "approved" : "drafted",
    };
    // Checked against the version they started from, so theirs never replaces a
    // colleague's without asking.
    const from = { ...q, updated_at: editedFrom };
    if (!(await save(change, from))) return;
    stop();
    if (done) onApproval?.();
    else onReopened?.();
  }

  async function markDone(anyLength = false) {
    if (length.over && !anyLength) return setAskLength(true);
    setAskLength(false);
    if (await save({ answer_status: "approved" })) onApproval?.();
  }

  async function fillIn(text: string): Promise<boolean> {
    const saved = await save({
      ai_draft: text,
      // "drafted" even with gaps left, so it isn't written again over theirs.
      answer_status: "drafted",
    });
    if (saved) onReopened?.();
    return saved;
  }

  async function unapprove() {
    if (await save({ answer_status: "drafted" })) onReopened?.();
  }

  async function keepMine() {
    if (!conflict) return;
    const { change, theirs } = conflict;
    if (!(await save(change, theirs))) return;
    stop();
    if (change.answer_status === "approved") onApproval?.();
  }

  function keepTheirs() {
    if (!conflict) return;
    onUpdate(conflict.theirs);
    setConflict(null);
    stop();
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

      <SentBackNote q={q} />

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
                  edit(p.answer);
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
                edit(q.ai_draft ?? "");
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
          <GapForm
            questionId={q.id}
            text={q.ai_draft}
            version={q.updated_at}
            saving={saving}
            onFill={fillIn}
          />
        ) : (
          <button
            className="btn primary"
            onClick={() => markDone()}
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

      {!editing && (
        <SignOff
          q={q}
          team={team}
          opportunityId={opportunityId}
          onUpdate={onUpdate}
          onChecked={() => onApproval?.()}
        />
      )}

      {/* Unanswered CTA */}
      {q.answer_status === "unanswered" && !isStreaming && !editing && (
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
          <button className="btn" onClick={() => edit(q.ai_draft ?? "")}>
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
            if (!editing) edit(q.ai_draft ?? "");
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

/** Good enough to mark as done in one go. One over the limit needs a person. */
function isStrongDraft(q: OppQuestion): boolean {
  return (
    q.answer_status === "drafted" &&
    q.confidence_level === "high" &&
    !hasGaps(q.ai_draft ?? "") &&
    !lengthNote(q.ai_draft ?? "", q).over
  );
}

/** Everyone's questions, this person's, or those they have to check. */
type View = "all" | "mine" | "check";

// ── Section ───────────────────────────────────────────────────────────────────

export function QuestionsSection({
  opportunityId,
  initialTotal,
  onApproval,
  roofing,
  hasProof,
  detailsAt,
  team,
  shareKey,
}: {
  opportunityId: string;
  initialTotal: number;
  onApproval?: () => void;
  roofing: boolean;
  /** False when there's little to write a draft from yet. */
  hasProof: boolean;
  /** When the firm last added something its answers are written from. */
  detailsAt: string | null;
  team: BidTeam | null;
  /** Changes when questions are shared out, so the names are read again. */
  shareKey: number;
}) {
  const [questions, setQuestions] = useState<OppQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  /** The question on screen, or null for the list of them. */
  const [openId, setOpenId] = useState<string | null>(null);
  /** Which of them to list. Until they choose, it's the ones waiting for them. */
  const [chosenView, setChosenView] = useState<View | null>(null);
  const [answeringAll, setAnsweringAll] = useState(false);
  const [answerProgress, setAnswerProgress] = useState<{
    answered: number;
    total: number;
  } | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [past, setPast] = useState<Record<string, PastAnswer[]>>({});

  useEffect(() => {
    if (initialTotal > 0) loadQuestions();
  }, [initialTotal, shareKey]); // eslint-disable-line react-hooks/exhaustive-deps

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

  async function answerAll(rows: OppQuestion[]) {
    if (rows.length === 0) return;

    setAnsweringAll(true);
    setAnswerProgress({ answered: 0, total: rows.length });

    await draftAnswers(
      opportunityId,
      rows.map((q) => q.id),
      setAnswerProgress,
    );

    // Single reload after all questions are answered
    await loadQuestions();
    onApproval?.();
    setAnsweringAll(false);
    setAnswerProgress(null);
  }

  async function approveAllHighConfidence() {
    setApprovingAll(true);
    const toApprove = listed.filter(isStrongDraft);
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

  const checking = team?.checker === team?.me ? team?.checker : null;
  const views: Record<View, OppQuestion[]> = {
    check: questions.filter((q) => needsSignOff(q, checking)),
    mine: questions.filter((q) => team && q.assigned_to === team.me),
    all: questions,
  };
  const choices = (["check", "mine", "all"] as const).filter(
    (v) => v === "all" || views[v].length > 0,
  );
  const view =
    chosenView && choices.includes(chosenView)
      ? chosenView
      : views.check.length > 0
        ? "check"
        : views.mine.some((q) => q.answer_status !== "approved")
          ? "mine"
          : "all";
  const listed = views[view];

  const approved = questions.filter(
    (q) => q.answer_status === "approved",
  ).length;
  const signedOff = questions.filter(
    (q) => q.answer_status === "approved" && q.signed_off_at,
  ).length;
  const unanswered = listed.filter((q) => q.answer_status === "unanswered");
  const again = listed.filter((q) => canWriteAgain(q, detailsAt));
  const highConfDrafted = listed.filter(isStrongDraft).length;

  const open = questions.find((q) => q.id === openId);
  const openIndex = listed.findIndex((q) => q.id === openId);

  /** The next one on the list with something to do, going round to the start. */
  function nextToDo(from: number): OppQuestion | undefined {
    return [
      ...listed.slice(from + 1),
      ...listed.slice(0, Math.max(from, 0)),
    ].find((q) => view === "check" || q.answer_status !== "approved");
  }

  function show(id: string | null) {
    setOpenId(id);
    document.getElementById("questions")?.scrollIntoView();
  }

  const progress = (
    <div>
      <div style={{ fontSize: 15, color: "var(--muted)" }}>
        {approved} of {questions.length} done
        {team?.checker && `, ${signedOff} signed off`}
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
    const writer = view === "mine" ? null : nameOf(team, open.assigned_to);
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
          {openIndex >= 0 &&
            `${view === "all" ? "Question " : view === "mine" ? "Yours: " : "To check: "}${openIndex + 1} of ${listed.length}`}
          {writer && `${openIndex >= 0 ? " · " : ""}For ${writer}`}
        </p>
        <QuestionCard
          key={open.id}
          q={open}
          team={team}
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
          <DraftAll
            unanswered={unanswered}
            again={hasProof ? again : []}
            primary={hasProof}
            progress={answeringAll ? answerProgress : null}
            onDraft={answerAll}
          />
        </div>
      </div>

      {loading && questions.length === 0 ? (
        <p style={{ fontSize: 15, color: "var(--muted)" }}>
          Loading questions…
        </p>
      ) : (
        <>
          {progress}
          {choices.length > 1 && (
            <div
              role="group"
              aria-label="Which questions to show"
              style={{
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                marginBottom: 12,
              }}
            >
              {choices.map((v) => (
                <button
                  key={v}
                  className="btn"
                  aria-pressed={v === view}
                  onClick={() => setChosenView(v)}
                  style={
                    v === view
                      ? { borderColor: "var(--ink)", fontWeight: 600 }
                      : undefined
                  }
                >
                  {{ check: "To check", mine: "Yours", all: "All" }[v]} (
                  {views[v].length})
                </button>
              ))}
            </div>
          )}
          <div className="card" style={{ overflow: "hidden" }}>
            {listed.map((q) => {
              const status =
                readUnsaved(q.id) || hasUnsavedGaps(q.id)
                  ? NOT_SAVED
                  : (teamStatus(q, team) ??
                    STATUS_TEXT[q.answer_status] ??
                    STATUS_TEXT.unanswered);
              const about = [
                nameOf(team, q.assigned_to) &&
                  `For ${nameOf(team, q.assigned_to)}`,
                q.weighting && `Worth ${q.weighting}`,
              ].filter(Boolean);
              return (
                <button
                  key={q.id}
                  className="row-link"
                  onClick={() => show(q.id)}
                >
                  <span className="row-main">
                    <span className="clamp-2">{q.question_text}</span>
                    {about.length > 0 && (
                      <span className="row-meta" style={{ display: "block" }}>
                        {about.join(" · ")}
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

/** One thing to know before sending. Opens to say which questions it's about. */
function SendWarning({
  items,
  text,
}: {
  items: OppQuestion[];
  text: (count: number) => string;
}) {
  if (items.length === 0) return null;
  return (
    <details style={{ fontSize: 15, marginBottom: 6 }}>
      <summary style={{ cursor: "pointer", color: "var(--warn)" }}>
        {text(items.length)}
      </summary>
      <ul className="how-to" style={{ marginTop: 6 }}>
        {items.map((q) => (
          <li key={q.id}>
            {q.question_text.length > 80
              ? `${q.question_text.slice(0, 80)}…`
              : q.question_text}
          </li>
        ))}
      </ul>
    </details>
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
  team,
}: {
  opportunityId: string;
  team: BidTeam | null;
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
  const [rows, setRows] = useState<OppQuestion[] | null>(null);
  const check: SendCheck<OppQuestion> | null =
    rows && checkBeforeSending(rows, team?.checker ?? null);
  const [howToSubmit, setHowToSubmit] = useState<string[]>([]);

  useEffect(() => {
    if (requirements + questions === 0) return;
    fetch(`/api/opportunities/${opportunityId}/questions`)
      .then((r) => r.json())
      .then((data: { questions: OppQuestion[] }) => {
        const all = data.questions ?? [];
        setHowToSubmit(
          dropRepeatedInstructions(all)
            .filter((q) => q.question_class === "guidance")
            .map((q) => q.question_text),
        );
        setRows(all);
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

      {check && (
        <div style={{ marginBottom: 14 }}>
          <SendWarning
            items={check.mustFinish}
            text={(n) =>
              `${n} must-have${n === 1 ? "" : "s"} to finish before you can download it to send`
            }
          />
          <SendWarning
            items={check.unsigned}
            text={(n) =>
              `${n} answer${n === 1 ? "" : "s"} for ${nameOf(team, team?.checker)} to sign off before you can download it to send`
            }
          />
          {check.empty && check.mustFinish.length === 0 ? (
            <p style={{ fontSize: 15, color: "var(--warn)", margin: 0 }}>
              No answers are marked as done yet, so there&apos;s nothing to
              send.
            </p>
          ) : (
            <SendWarning
              items={check.leftOut}
              text={(n) =>
                n === 1
                  ? "1 question isn't done, so the one to send leaves it out"
                  : `${n} questions aren't done, so the one to send leaves them out`
              }
            />
          )}
          <SendWarning
            items={check.tooLong}
            text={(n) =>
              `${n} answer${n === 1 ? " is" : "s are"} longer than the buyer allows`
            }
          />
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
            {!check ||
            check.empty ||
            check.mustFinish.length > 0 ||
            check.unsigned.length > 0 ? (
              <span
                className="btn primary"
                aria-disabled="true"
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
