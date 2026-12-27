// Answers the firm finished on earlier bids, offered again when a buyer asks much
// the same thing. They are read from the bids themselves, so there is no second copy
// to go out of date.

import { generateEmbeddingsBatch } from "@/lib/embeddings";
import { presetSectionFor } from "@/lib/response-preset";
import type { RetrievedChunk } from "@/lib/schema";
import { getServiceSupabase } from "@/lib/supabase-service";

export interface PastAnswer {
  id: string;
  question: string;
  answer: string;
  /** The bid it was written for. */
  bid: string;
  finished_at: string;
}

/** The newest ones. A firm with more than this has said it all before. */
const MAX_READ = 300;
const EMBED_BATCH = 100;
const PER_QUESTION = 2;
/**
 * How close two questions must be. Buyers word the same question very differently,
 * so two about the same roofing heading need less. On ten pairs worded differently,
 * matching ones scored 0.41 to 0.75 and the closest wrong one 0.51.
 */
const CLOSE = 0.55;
const CLOSE_ON_SAME_TOPIC = 0.4;

/** Finished answers from the firm's other bids, newest first. */
export async function getPastAnswers(
  orgId: string,
  exceptOpportunityId: string | null,
): Promise<PastAnswer[]> {
  const supabase = getServiceSupabase();
  let query = supabase
    .from("opportunity_questions")
    .select(
      "id, question_text, ai_draft, updated_at, opportunity_id, opportunities(title)",
    )
    .eq("org_id", orgId)
    .eq("answer_status", "approved")
    .eq("question_class", "question")
    .eq("suggest_again", true)
    .order("updated_at", { ascending: false })
    .limit(MAX_READ);
  if (exceptOpportunityId) {
    query = query.neq("opportunity_id", exceptOpportunityId);
  }
  const [
    { data, error },
    { data: forClients, error: clientError },
    { data: removed, error: removedError },
  ] = await Promise.all([
    query,
    supabase
      .from("bid_pipeline")
      .select("opportunity_id")
      .eq("org_id", orgId)
      .not("client_id", "is", null),
    supabase
      .from("removed_bids")
      .select("opportunity_id")
      .eq("org_id", orgId)
      .not("bid->>client_id", "is", null),
  ]);
  const failure = error ?? clientError ?? removedError;
  if (failure) {
    throw new Error(`Failed to load past answers: ${failure.message}`);
  }
  // What was written for a client is about someone else.
  const client = new Set(
    [...(forClients ?? []), ...(removed ?? [])].map(
      (row) => row.opportunity_id,
    ),
  );
  return (data ?? [])
    .filter((row) => row.ai_draft?.trim() && !client.has(row.opportunity_id))
    .map((row) => {
      const job = row.opportunities as unknown as { title: string } | null;
      return {
        id: row.id,
        question: row.question_text,
        answer: row.ai_draft,
        bid: job?.title ?? "an earlier bid",
        finished_at: row.updated_at,
      };
    });
}

function closeness(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/**
 * Compares all the questions with all the past answers at once, and returns a
 * lookup of the closest for each. Finding none is normal, and so is failing: a bid
 * can always be written without them.
 */
export async function matchPastAnswers(
  questions: string[],
  past: PastAnswer[],
): Promise<(question: string) => PastAnswer[]> {
  if (past.length === 0 || questions.length === 0) return () => [];
  const texts = [...new Set([...questions, ...past.map((p) => p.question)])];
  const vectors = new Map<string, number[]>();
  try {
    const batches = Array.from(
      { length: Math.ceil(texts.length / EMBED_BATCH) },
      (_, i) => texts.slice(i * EMBED_BATCH, (i + 1) * EMBED_BATCH),
    );
    const found = (
      await Promise.all(batches.map(generateEmbeddingsBatch))
    ).flat();
    texts.forEach((text, i) => vectors.set(text, found[i]));
  } catch (error) {
    console.error("[past-answers] comparing failed:", error);
    return () => [];
  }
  return (question) => {
    const wanted = vectors.get(question);
    if (!wanted) return [];
    const topic = presetSectionFor(question)?.id;
    const seen = new Set<string>();
    return (
      past
        .map((p) => ({ p, score: closeness(wanted, vectors.get(p.question)!) }))
        .filter(
          ({ p, score }) =>
            score >= CLOSE ||
            (score >= CLOSE_ON_SAME_TOPIC &&
              topic !== undefined &&
              presetSectionFor(p.question)?.id === topic),
        )
        .sort((a, b) => b.score - a.score)
        // The same answer sent on several bids is offered once.
        .filter(({ p }) => !seen.has(p.answer) && seen.add(p.answer))
        .slice(0, PER_QUESTION)
        .map(({ p }) => p)
    );
  };
}

/** A past answer as a source for a new draft. */
export function pastAnswerChunk(past: PastAnswer): RetrievedChunk {
  return {
    id: past.id,
    document_id: past.id,
    document_title: `Your answer for ${past.bid}`,
    content: `The business wrote and approved this answer for a DIFFERENT job, "${past.bid}". Reuse what it says about the business: its people, methods, checks and results. Never carry over that job's dates, sizes, site, buyer, products or promises: use "About the job" for those, or [ADD: …].
They were asked: ${past.question}
They answered: ${past.answer}`,
    similarity: 1,
    metadata: null,
  };
}

/** What the firm has already said on each question, ready to draft from. */
export async function pastAnswerSources(
  orgId: string,
  exceptOpportunityId: string | null,
  questions: string[],
): Promise<(question: string) => RetrievedChunk[]> {
  try {
    const past = await getPastAnswers(orgId, exceptOpportunityId);
    const matchesFor = await matchPastAnswers(questions, past);
    return (question) => matchesFor(question).map(pastAnswerChunk);
  } catch (error) {
    console.error("[past-answers]", error);
    return () => [];
  }
}
