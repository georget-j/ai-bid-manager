"use client";

import { useState } from "react";
import {
  nameOf,
  needsSignOff,
  type BidTeam,
  type TeamFields,
} from "@/lib/bid-team";
import { saveAnswer, type AnswerChange, type SavedAnswer } from "./save-answer";

type Answer = SavedAnswer & TeamFields & { answer_status: string };

/** What the person checking wants changed, until the answer is done again. */
export function SentBackNote({ q }: { q: Answer }) {
  if (!q.sent_back_note || q.answer_status === "approved") return null;
  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--warn-tint)",
        borderRadius: "var(--r-sm)",
        fontSize: 15,
        marginBottom: 10,
        whiteSpace: "pre-line",
      }}
    >
      <strong>Sent back to change:</strong> {q.sent_back_note}
    </div>
  );
}

/** Under a finished answer, when someone has to sign it off before it's sent. */
export function SignOff<T extends Answer>({
  q,
  team,
  opportunityId,
  onUpdate,
  onChecked,
}: {
  q: T;
  team: BidTeam | null;
  opportunityId: string;
  onUpdate: (updated: T) => void;
  /** Signed off or sent back, so the next one can open. */
  onChecked: () => void;
}) {
  /** What they want changed, once they've pressed Send back. */
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!team?.checker || q.answer_status !== "approved") return null;

  if (!needsSignOff(q, team.checker) || team.checker !== team.me) {
    const signer = nameOf(team, q.signed_off_by);
    return (
      <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "12px 0 0" }}>
        {q.signed_off_at
          ? `✓ Signed off${signer ? ` by ${signer}` : ""}`
          : `Waiting for ${nameOf(team, team.checker)} to sign it off.`}
      </p>
    );
  }

  async function save(change: AnswerChange) {
    setSaving(true);
    setError(null);
    const result = await saveAnswer(opportunityId, q, change);
    setSaving(false);
    if (result.ok) {
      onUpdate(result.question);
      onChecked();
    } else if (result.conflict) {
      onUpdate(result.conflict);
      setError("This answer has just been changed. Read it again.");
    } else {
      setError(result.error);
    }
  }

  return (
    <div style={{ marginTop: 12 }}>
      {note === null ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            className="btn primary"
            onClick={() => save({ signed_off: true })}
            disabled={saving}
          >
            {saving ? "Saving…" : "Sign it off"}
          </button>
          <button className="btn" onClick={() => setNote("")} disabled={saving}>
            Send it back
          </button>
        </div>
      ) : (
        <>
          <label style={{ fontSize: 15, fontWeight: 600 }}>
            What needs changing?
            <textarea
              className="input"
              autoFocus
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              style={{ width: "100%", marginTop: 6, fontWeight: 400 }}
            />
          </label>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button
              className="btn primary"
              onClick={() => save({ sent_back_note: note })}
              disabled={saving || !note.trim()}
            >
              {saving ? "Saving…" : "Send it back"}
            </button>
            <button
              className="btn ghost"
              onClick={() => setNote(null)}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
        </>
      )}
      {error && (
        <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
