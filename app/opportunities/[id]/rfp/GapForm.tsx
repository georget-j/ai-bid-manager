"use client";

// A box for each gap the draft left, so nobody has to find it in the text.

import { useState } from "react";
import { fillGaps, findGaps } from "@/lib/answer-gaps";
import { dropUnsaved, keepUnsaved, readUnsaved } from "@/lib/unsaved-answers";

type Values = Record<string, string | null>;

const place = (questionId: string) => `${questionId}:gaps`;

/** What they typed earlier and left without saving. */
function readKept(questionId: string): Values {
  try {
    return JSON.parse(readUnsaved(place(questionId))?.text ?? "{}") as Values;
  } catch {
    return {};
  }
}

export const hasUnsavedGaps = (questionId: string) =>
  readUnsaved(place(questionId)) !== null;

export function GapForm({
  questionId,
  text,
  version,
  saving,
  onFill,
}: {
  questionId: string;
  text: string;
  /** The answer's updated_at. */
  version: string;
  saving: boolean;
  /** The answer with what they typed in it. True once it's saved. */
  onFill: (text: string) => Promise<boolean>;
}) {
  const [values, setValues] = useState(() => readKept(questionId));
  const gaps = findGaps(text);
  if (gaps.length === 0) return null;

  const ready = gaps.some(
    (g) => values[g.key] === null || values[g.key]?.trim(),
  );

  function set(key: string, value: string | null) {
    const next = { ...values, [key]: value };
    setValues(next);
    if (Object.values(next).every((v) => v === "")) {
      dropUnsaved(place(questionId));
    } else {
      keepUnsaved(place(questionId), {
        text: JSON.stringify(next),
        base: version,
      });
    }
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!(await onFill(fillGaps(text, values)))) return;
        dropUnsaved(place(questionId));
        setValues({});
      }}
      style={{
        margin: "12px 0",
        padding: "14px 16px",
        background: "var(--warn-tint)",
        border: "1px solid #fcd34d",
        borderRadius: "var(--r-sm)",
      }}
    >
      <p style={{ fontSize: 16, fontWeight: 600, margin: "0 0 2px" }}>
        {gaps.length === 1
          ? "1 thing only you know"
          : `${gaps.length} things only you know`}
      </p>
      <p style={{ fontSize: 14, color: "var(--ink-2)", margin: "0 0 12px" }}>
        Leaving one out takes its sentence out of the answer.
      </p>
      {gaps.map((g, i) => {
        const id = `${questionId}-gap-${i}`;
        const out = values[g.key] === null;
        return (
          <div key={g.key} style={{ marginBottom: 14 }}>
            <label
              htmlFor={id}
              style={{ display: "block", fontSize: 15, fontWeight: 600 }}
            >
              {g.label}
            </label>
            {g.context && (
              <p
                id={`${id}-where`}
                className="clamp-2"
                style={{
                  fontSize: 14,
                  color: "var(--ink-2)",
                  margin: "0 0 4px",
                  textDecoration: out ? "line-through" : undefined,
                }}
              >
                {g.context}
              </p>
            )}
            {!out && (
              <input
                id={id}
                className="input"
                aria-describedby={g.context ? `${id}-where` : undefined}
                value={values[g.key] ?? ""}
                onChange={(e) => set(g.key, e.target.value)}
              />
            )}
            <button
              type="button"
              id={out ? id : undefined}
              className="btn ghost"
              aria-label={`${out ? "Put it back" : "Leave this out"}: ${g.label}`}
              onClick={() => set(g.key, out ? "" : null)}
              style={{ marginTop: 4 }}
            >
              {out ? "Put it back" : "Leave this out"}
            </button>
          </div>
        );
      })}
      <button className="btn primary" disabled={!ready || saving}>
        {saving ? "Saving…" : "Put these in the answer"}
      </button>
    </form>
  );
}
