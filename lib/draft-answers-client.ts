// Browser side of POST /questions/answer-all.

export interface DraftProgress {
  answered: number;
  total: number;
}

/**
 * Draft an answer to each question. The server stops before its time limit on a
 * long tender, so this asks again for the rest until they are all done or a
 * round gets nowhere. Returns how many were left undone.
 */
export async function draftAnswers(
  opportunityId: string,
  questionIds: string[],
  onProgress?: (progress: DraftProgress) => void,
): Promise<number> {
  const total = questionIds.length;
  let left = new Set(questionIds);

  while (left.size > 0) {
    const before = left.size;
    try {
      const res = await fetch(
        `/api/opportunities/${opportunityId}/questions/answer-all`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionIds: [...left] }),
        },
      );
      if (!res.ok || !res.body) break;
      left = await readProgress(res.body, left, (n) =>
        onProgress?.({ answered: total - n, total }),
      );
    } catch {
      break;
    }
    if (left.size === before) break;
  }
  return left.size;
}

async function readProgress(
  body: ReadableStream<Uint8Array>,
  questionIds: ReadonlySet<string>,
  onLeft: (left: number) => void,
): Promise<Set<string>> {
  const left = new Set(questionIds);
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const event = JSON.parse(line.slice(5)) as { questionId?: string };
        if (event.questionId && left.delete(event.questionId)) {
          onLeft(left.size);
        }
      }
    }
  } catch {
    // The connection dropped. Whatever finished is saved.
  }
  return left;
}
