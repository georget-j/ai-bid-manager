// What someone has typed into an answer and not saved, kept in their own browser so
// that leaving the question, reloading or losing signal doesn't throw it away.

const PREFIX = "unsaved-answer:";

export interface UnsavedAnswer {
  text: string;
  /** The answer's updated_at when they started, to spot a change by someone else. */
  base: string;
}

/** Null on the server, and where the browser doesn't allow storage. */
function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readUnsaved(questionId: string): UnsavedAnswer | null {
  try {
    const kept = JSON.parse(store()?.getItem(PREFIX + questionId) ?? "null");
    return typeof kept?.text === "string" && typeof kept?.base === "string"
      ? { text: kept.text, base: kept.base }
      : null;
  } catch {
    return null;
  }
}

export function keepUnsaved(questionId: string, answer: UnsavedAnswer): void {
  try {
    store()?.setItem(PREFIX + questionId, JSON.stringify(answer));
  } catch {
    // Storage is full. The text is still on the page.
  }
}

export function dropUnsaved(questionId: string): void {
  try {
    store()?.removeItem(PREFIX + questionId);
  } catch {
    // Nothing was kept.
  }
}

/** On signing out, so the next person on this computer can't find it. */
export function dropAllUnsaved(): void {
  try {
    const all = store();
    if (!all) return;
    for (const key of Object.keys(all)) {
      if (key.startsWith(PREFIX)) all.removeItem(key);
    }
  } catch {
    // Nothing was kept.
  }
}
