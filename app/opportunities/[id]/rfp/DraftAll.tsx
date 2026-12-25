"use client";

// Drafting in one go: the ones not started, and the ones that came out unfinished.

import type { DraftProgress } from "@/lib/draft-answers-client";
import { readUnsaved } from "@/lib/unsaved-answers";
import { hasUnsavedGaps } from "./GapForm";

interface Row {
  id: string;
  answer_status: string;
  sent_back_note?: string | null;
}

/** An unfinished draft nobody has touched, so writing it again loses nothing. */
export function canWriteAgain(q: Row): boolean {
  return (
    q.answer_status === "needs-review" &&
    !q.sent_back_note &&
    !readUnsaved(q.id) &&
    !hasUnsavedGaps(q.id)
  );
}

export function DraftAll<T extends Row>({
  unanswered,
  again,
  primary,
  progress,
  onDraft,
}: {
  unanswered: T[];
  again: T[];
  /** False when the firm should add its past jobs first. */
  primary: boolean;
  /** Null when nothing is being written. */
  progress: DraftProgress | null;
  onDraft: (rows: T[]) => void;
}) {
  if (progress) {
    return (
      <button className="btn" disabled>
        Writing… ({progress.answered} of {progress.total})
      </button>
    );
  }
  return (
    <>
      {unanswered.length > 1 && (
        <button
          className={primary ? "btn primary" : "btn"}
          onClick={() => onDraft(unanswered)}
        >
          Write first drafts for all {unanswered.length}
        </button>
      )}
      {unanswered.length === 0 && again.length > 1 && (
        <div>
          <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 6px" }}>
            Added past jobs or documents since these were written?
          </p>
          <button className="btn" onClick={() => onDraft(again)}>
            Write the {again.length} unfinished ones again
          </button>
        </div>
      )}
    </>
  );
}
