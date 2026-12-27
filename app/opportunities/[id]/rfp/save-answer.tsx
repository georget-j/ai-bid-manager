"use client";

// Saving one answer, and what to show when a colleague saved it first. Shared by
// the question and requirement cards.

export interface SavedAnswer {
  id: string;
  ai_draft: string | null;
  updated_at: string;
}

export type AnswerChange =
  | { ai_draft?: string; answer_status: string }
  /** From the person checking the bid. */
  | { signed_off: true }
  | { sent_back_note: string };

export type SaveResult<T> =
  { ok: true; question: T } | { ok: false; error: string; conflict?: T };

export async function saveAnswer<T extends SavedAnswer>(
  opportunityId: string,
  question: T,
  change: AnswerChange,
): Promise<SaveResult<T>> {
  const failed = {
    ok: false as const,
    error: "We couldn't save that. Please try again.",
  };
  try {
    const res = await fetch(
      `/api/opportunities/${opportunityId}/questions/${question.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...change,
          expected_updated_at: question.updated_at,
        }),
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      question?: T;
      error?: string;
      conflict?: T;
    };
    if (res.ok && data.question) return { ok: true, question: data.question };
    return {
      ok: false,
      error: data.error ?? failed.error,
      conflict: data.conflict,
    };
  } catch {
    return failed;
  }
}

/** Asks before an answer over the buyer's limit is marked as done. */
export function OverLimitNotice({
  limit,
  saving,
  onShorten,
  onSend,
}: {
  /** "500 words" */
  limit: string | null;
  saving: boolean;
  onShorten: () => void;
  onSend: () => void;
}) {
  return (
    <div
      role="alert"
      style={{
        padding: "12px 14px",
        background: "var(--warn-tint)",
        border: "1px solid #fcd34d",
        borderRadius: "var(--r-sm)",
        fontSize: 15,
        margin: "10px 0",
      }}
    >
      <p style={{ margin: "0 0 10px" }}>
        <strong>This is over the buyer&apos;s limit of {limit}.</strong> They
        may not read past it, or may not count the answer at all.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn primary" onClick={onShorten}>
          Shorten it
        </button>
        <button className="btn" onClick={onSend} disabled={saving}>
          {saving ? "Saving…" : "Mark as done anyway"}
        </button>
      </div>
    </div>
  );
}

/** Shows the colleague's version and lets the person choose. */
export function ConflictNotice({
  theirs,
  hasMine,
  saving,
  onKeepTheirs,
  onKeepMine,
}: {
  theirs: SavedAnswer;
  /** False when the person was only marking the answer, not rewriting it. */
  hasMine: boolean;
  saving: boolean;
  onKeepTheirs: () => void;
  onKeepMine: () => void;
}) {
  return (
    <div
      role="alert"
      style={{
        padding: "12px 14px",
        background: "var(--warn-tint)",
        border: "1px solid #fcd34d",
        borderRadius: "var(--r-sm)",
        fontSize: 15,
        margin: "10px 0",
      }}
    >
      <p style={{ fontWeight: 600, margin: "0 0 6px" }}>
        Someone else changed this answer while you had it open. It now says:
      </p>
      <p
        style={{
          whiteSpace: "pre-wrap",
          color: "var(--ink-2)",
          margin: "0 0 10px",
          maxHeight: 240,
          overflowY: "auto",
        }}
      >
        {theirs.ai_draft?.trim() || "Nothing. They cleared it."}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          className="btn primary"
          onClick={onKeepTheirs}
          disabled={saving}
        >
          {hasMine ? "Keep theirs" : "OK, show me that one"}
        </button>
        {hasMine && (
          <button className="btn" onClick={onKeepMine} disabled={saving}>
            {saving ? "Saving…" : "Replace it with mine"}
          </button>
        )}
      </div>
    </div>
  );
}
