"use client";

import { useState } from "react";
import { dropUnsaved, keepUnsaved, readUnsaved } from "@/lib/unsaved-answers";
import type { SavedAnswer } from "./save-answer";

/**
 * The text box on an answer. What's typed is kept in the browser until it is saved
 * or cancelled, so it is there when the person comes back to the question.
 */
export function useAnswerDraft(question: SavedAnswer) {
  const [kept] = useState(() => readUnsaved(question.id));
  const [open, setOpen] = useState(kept);
  const [restored, setRestored] = useState(kept !== null);

  function type(text: string, base = open?.base ?? question.updated_at) {
    setOpen({ text, base });
    if (text === (question.ai_draft ?? "")) dropUnsaved(question.id);
    else keepUnsaved(question.id, { text, base });
  }

  return {
    editing: open !== null,
    draft: open?.text ?? "",
    /** The version being edited, which may be older than the one saved since. */
    editedFrom: open?.base ?? question.updated_at,
    /** They typed this earlier and left without saving. */
    restored,
    type,
    edit: (text: string) => type(text, question.updated_at),
    stop: () => {
      dropUnsaved(question.id);
      setOpen(null);
      setRestored(false);
    },
  };
}
