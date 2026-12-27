// The parts of the buyer's documents that matter to one question, so a draft
// uses the real dates, sizes and site rules instead of leaving them blank.
//
// Tender files aren't in the search index, which holds only the firm's own
// documents. They are split and compared with the questions when drafting.

import { CACHE_TO_HERE } from "@/lib/ai-cache";
import { chunkText } from "@/lib/chunking";
import { generateEmbeddingsBatch } from "@/lib/embeddings";

export interface TenderSource {
  title: string;
  text: string;
}

/** A pack this short goes in whole. */
const WHOLE_PACK_CHARS = 12_000;
/** The most passages compared by meaning. A long pack is cut down to these first. */
const MAX_COMPARED = 400;
const EMBED_BATCH = 100;
const PASSAGES_PER_QUESTION = 7;
/** Passages every answer gets, because any of them can depend on these. */
const PASSAGES_FOR_ALL = 4;

const JOB_FACTS =
  "When the site is available, working hours, access and delivery rules, completion date, size of the roof, the roofing system and guarantee required, asbestos, and the building staying in use";

interface Passage {
  title: string;
  content: string;
  words: Set<string>;
  vector?: number[];
}

const STOP = new Set(
  "the and for are you your will with that this from have how what when which our any all can not was been they their into about please describe explain provide give details must should shall may".split(
    " ",
  ),
);

function keywords(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])
      .filter((w) => !STOP.has(w))
      .map((w) => w.replace(/(?:ing|ed|es|s)$/, "")),
  );
}

function similarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/** Scores passages by the question's words, counting rare ones for more. */
function keywordScorer(passages: Passage[]) {
  const seenIn = new Map<string, number>();
  for (const p of passages) {
    for (const w of p.words) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
  }
  return (query: string) => {
    const wanted = [...keywords(query)];
    return (p: Passage) =>
      wanted.reduce(
        (sum, w) =>
          p.words.has(w)
            ? sum + Math.log(1 + passages.length / seenIn.get(w)!)
            : sum,
        0,
      );
  };
}

function top(
  passages: Passage[],
  score: (p: Passage) => number,
  count: number,
): Passage[] {
  return passages
    .map((p) => ({ p, s: score(p) }))
    .filter(({ s }) => s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, count)
    .map(({ p }) => p);
}

function write(passages: Array<{ title: string; content: string }>): string {
  return passages.map((p) => `[${p.title}]\n${p.content}`).join("\n\n");
}

async function embedAll(texts: string[]): Promise<number[][]> {
  const batches: string[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    batches.push(texts.slice(i, i + EMBED_BATCH));
  }
  return (await Promise.all(batches.map(generateEmbeddingsBatch))).flat();
}

/**
 * Reads the pack once for all the questions being drafted, and returns what
 * each of them needs from it. An empty string means there is nothing to use.
 */
export async function tenderContextFor(
  sources: TenderSource[],
  questions: string[],
): Promise<(question: string) => string> {
  const filled = sources.filter((s) => s.text.trim());
  const total = filled.reduce((n, s) => n + s.text.length, 0);
  if (total === 0 || questions.length === 0) return () => "";
  if (total <= WHOLE_PACK_CHARS) {
    const whole = write(
      filled.map((s) => ({ title: s.title, content: s.text.trim() })),
    );
    return () => whole;
  }

  let passages: Passage[] = filled.flatMap((s) =>
    chunkText(s.text, s.title).map(({ content }) => ({
      title: s.title,
      content,
      words: keywords(content),
    })),
  );
  if (passages.length > MAX_COMPARED) {
    const byWords = keywordScorer(passages);
    const scorers = [JOB_FACTS, ...questions].map(byWords);
    const kept = new Set(
      top(passages, (p) => Math.max(...scorers.map((s) => s(p))), MAX_COMPARED),
    );
    passages = passages.filter((p) => kept.has(p));
  }

  const queries = [JOB_FACTS, ...new Set(questions)];
  let scorerFor: (query: string) => (p: Passage) => number;
  try {
    const vectors = await embedAll([
      ...passages.map((p) => p.content),
      ...queries,
    ]);
    passages.forEach((p, i) => (p.vector = vectors[i]));
    const queryVectors = new Map(
      queries.map((q, i) => [q, vectors[passages.length + i]]),
    );
    scorerFor = (query) => (p) =>
      similarity(p.vector!, queryVectors.get(query)!);
  } catch (err) {
    // Matching on words is worse than on meaning, but better than nothing.
    console.error("[tender-context] embedding failed:", err);
    scorerFor = keywordScorer(passages);
  }

  const forAll = new Set(top(passages, scorerFor(JOB_FACTS), PASSAGES_FOR_ALL));
  return (question) => {
    const own = new Set(
      top(passages, scorerFor(question), PASSAGES_PER_QUESTION),
    );
    // Each part in the order the buyer wrote it, so a clause and its table stay
    // together. The part every question gets is first, so OpenAI can keep it.
    return [
      write(passages.filter((p) => forAll.has(p))) + CACHE_TO_HERE,
      write(passages.filter((p) => own.has(p) && !forAll.has(p))),
    ]
      .filter(Boolean)
      .join("\n\n");
  };
}
