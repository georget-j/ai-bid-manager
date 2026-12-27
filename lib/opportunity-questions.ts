// Saving the questions pulled out of a tender without losing the firm's work.
//
// Questions are pulled out again whenever a tender file is added, so a second
// run has to line up with the first: a question that is still there keeps its
// answer, and an answered question is never deleted.

import { PRESET_SOURCE, presetSectionFor } from "@/lib/response-preset";
import type { MustHave } from "@/lib/must-haves";
import type { ExtractedQuestion } from "@/lib/rfp-extract";
import type { getServiceSupabase } from "@/lib/supabase-service";

const TOPIC_TO_TYPE: Record<string, string> = {
  security_compliance: "technical",
  pricing: "financial",
  technical: "technical",
  engineering: "technical",
};

/** The columns that come from the tender. Everything else belongs to the firm. */
export interface QuestionFields {
  question_text: string;
  section_ref: string | null;
  question_type: string;
  question_class: string;
  word_limit: number | null;
  page_limit?: number | null;
  char_limit?: number | null;
  weighting?: string | null;
  is_mandatory: boolean;
  priority: string;
  source_document: string | null;
  source_document_id: string | null;
  sort_order: number;
  /** Null when nobody has read the tender for them. */
  must_haves?: MustHave[] | null;
}

export interface ExistingQuestion {
  id: string;
  question_text: string;
  question_class?: string;
  source_document: string | null;
  sort_order: number | null;
  ai_draft: string | null;
  answer_status: string;
}

export interface QuestionPlan {
  insert: QuestionFields[];
  update: Array<{
    id: string;
    fields: QuestionFields & { answer_status?: string };
  }>;
  deleteIds: string[];
}

export function toQuestionFields(
  q: ExtractedQuestion,
  source: { label: string | null; documentId: string | null },
  sortOrder: number,
): QuestionFields {
  return {
    question_text: q.text,
    section_ref: q.section || null,
    question_type: TOPIC_TO_TYPE[q.topic] ?? "general",
    question_class: q.question_class,
    word_limit: q.word_limit,
    page_limit: q.page_limit ?? null,
    char_limit: q.char_limit ?? null,
    weighting: q.weighting ?? null,
    is_mandatory: q.mandatory,
    priority: q.priority,
    source_document: source.label,
    source_document_id: source.documentId,
    sort_order: sortOrder,
    must_haves: q.must_haves ?? null,
  };
}

export function questionKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
}

/**
 * The same question worded slightly differently. The model rewords a little
 * between runs. Numbers and single letters must match exactly, because "Part A"
 * and "Part B", or 5 and 10 years, are different questions.
 */
export function isRewording(a: string, b: string): boolean {
  const wa = words(a);
  const wb = words(b);
  const all = new Set([...wa, ...wb]);
  let shared = 0;
  for (const w of all) {
    if (wa.has(w) && wb.has(w)) shared++;
    else if (/\d/.test(w) || (w.length === 1 && w !== "a")) return false;
  }
  // "a" is usually an article, so compare it only where it names a part or lot.
  const label = /\b(?:part|lot|section|item|option)\s+([a-z0-9])\b/gi;
  const la = [...a.matchAll(label)].map((m) => m[1].toLowerCase()).join();
  const lb = [...b.matchAll(label)].map((m) => m[1].toLowerCase()).join();
  return la === lb && all.size > 0 && shared / all.size >= 0.8;
}

/**
 * Buyers put the same instruction in the notice and in each document. Listing it
 * once is enough, in its fullest wording. Questions are left alone: two that look
 * alike can be about different roofs.
 */
export function dropRepeatedInstructions<
  T extends Pick<QuestionFields, "question_text" | "question_class">,
>(items: T[]): T[] {
  const plain = (q: T) =>
    ` ${(q.question_text.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(" ")} `;
  let kept: T[] = [];
  for (const item of items) {
    const same =
      item.question_class === "guidance"
        ? kept.filter(
            (k) =>
              k.question_class === "guidance" &&
              (plain(k).includes(plain(item)) ||
                plain(item).includes(plain(k)) ||
                isRewording(k.question_text, item.question_text)),
          )
        : [];
    if (same.some((k) => plain(k).length >= plain(item).length)) continue;
    // One that says it all takes the place of those that say part of it.
    kept =
      same.length > 0
        ? kept.flatMap((k) =>
            k === same[0] ? [item] : same.includes(k) ? [] : [k],
          )
        : [...kept, item];
  }
  return kept;
}

function hasWork(q: ExistingQuestion): boolean {
  return Boolean(q.ai_draft?.trim()) || q.answer_status === "approved";
}

/** Instructions have no answer box, so an answer already written would be hidden. */
function keepShowing(
  row: ExistingQuestion,
  fields: QuestionFields,
): QuestionFields {
  return row.question_class &&
    fields.question_class === "guidance" &&
    hasWork(row)
    ? { ...fields, question_class: row.question_class }
    : fields;
}

/**
 * Work out what to write. `unreadSources` are tender files that couldn't be
 * read this time: their questions stay, because nothing says they've gone.
 * Preset headings aren't in the tender, so they stay too, until the buyer turns
 * out to ask the same thing.
 */
export function planQuestions(
  existing: ExistingQuestion[],
  extracted: QuestionFields[],
  unreadSources: ReadonlySet<string> = new Set(),
): QuestionPlan {
  const left = new Set(existing);
  const byKey = new Map(existing.map((q) => [questionKey(q.question_text), q]));
  const plan: QuestionPlan = { insert: [], update: [], deleteIds: [] };
  const unmatched: QuestionFields[] = [];

  for (const fields of extracted) {
    const same = byKey.get(questionKey(fields.question_text));
    if (same && left.delete(same)) {
      plan.update.push({ id: same.id, fields: keepShowing(same, fields) });
    } else unmatched.push(fields);
  }

  for (const fields of unmatched) {
    const reworded = [...left].find((q) =>
      isRewording(q.question_text, fields.question_text),
    );
    if (!reworded) {
      plan.insert.push(fields);
      continue;
    }
    left.delete(reworded);
    plan.update.push({
      id: reworded.id,
      // The buyer's words changed, so an approved answer needs another look.
      fields:
        reworded.answer_status === "approved"
          ? { ...keepShowing(reworded, fields), answer_status: "drafted" }
          : keepShowing(reworded, fields),
    });
  }

  const asked = new Set(
    extracted
      .filter((f) => f.question_class === "question")
      .map((f) => presetSectionFor(f.question_text)?.id),
  );
  for (const q of left) {
    if (
      q.source_document === PRESET_SOURCE &&
      !asked.has(presetSectionFor(q.question_text)?.id)
    ) {
      continue;
    }
    const unread = q.source_document && unreadSources.has(q.source_document);
    if (!hasWork(q) && !unread) plan.deleteIds.push(q.id);
  }
  return plan;
}

export interface SavedCounts {
  total: number;
  requirements: number;
  questions: number;
  guidance: number;
}

export function countQuestions(
  rows: Array<{ question_class: string }>,
): SavedCounts {
  const count = (c: string) =>
    rows.filter((r) => r.question_class === c).length;
  return {
    total: rows.length,
    requirements: count("requirement"),
    questions: count("question"),
    guidance: count("guidance"),
  };
}

/** Add first and delete last, so a failure part-way never loses a question. */
export async function saveQuestions(
  supabase: ReturnType<typeof getServiceSupabase>,
  opportunityId: string,
  orgId: string,
  extracted: QuestionFields[],
  options: { unreadSources?: ReadonlySet<string>; keepAll?: boolean } = {},
): Promise<{ added: number; counts: SavedCounts }> {
  const { data: existing, error: readError } = await supabase
    .from("opportunity_questions")
    .select(
      "id, question_text, question_class, source_document, sort_order, ai_draft, answer_status",
    )
    .eq("opportunity_id", opportunityId)
    .eq("org_id", orgId);
  if (readError) throw new Error(readError.message);

  const plan = planQuestions(
    (existing ?? []) as ExistingQuestion[],
    extracted,
    options.unreadSources,
  );

  if (plan.insert.length > 0) {
    const { error } = await supabase.from("opportunity_questions").insert(
      plan.insert.map((fields) => ({
        ...fields,
        opportunity_id: opportunityId,
        org_id: orgId,
        answer_status: "unanswered",
      })),
    );
    if (error) throw new Error(error.message);
  }

  const updates = await Promise.all(
    plan.update.map(({ id, fields }) =>
      supabase
        .from("opportunity_questions")
        .update(fields)
        .eq("id", id)
        .eq("org_id", orgId),
    ),
  );
  const failed = updates.find((u) => u.error);
  if (failed?.error) throw new Error(failed.error.message);

  if (plan.deleteIds.length > 0 && !options.keepAll) {
    const { error } = await supabase
      .from("opportunity_questions")
      .delete()
      .in("id", plan.deleteIds)
      .eq("org_id", orgId);
    if (error) throw new Error(error.message);
  }

  const { data: saved, error } = await supabase
    .from("opportunity_questions")
    .select("question_class")
    .eq("opportunity_id", opportunityId)
    .eq("org_id", orgId);
  if (error) throw new Error(error.message);

  return { added: plan.insert.length, counts: countQuestions(saved ?? []) };
}
