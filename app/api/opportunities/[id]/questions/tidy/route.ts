export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { settleMustHaves } from "@/lib/must-haves-store";
import { tidyQuestions } from "@/lib/merge-requirements";
import {
  saveQuestions,
  type QuestionFields,
} from "@/lib/opportunity-questions";
import { getRequestOrgId } from "@/lib/org";
import { PRESET_SOURCE } from "@/lib/response-preset";
import { getServiceSupabase } from "@/lib/supabase-service";

const TIDY_MS = 45_000;

const FIELDS =
  "question_text, section_ref, question_type, question_class, word_limit, page_limit, char_limit, weighting, is_mandatory, priority, source_document, source_document_id, sort_order, must_haves";

/** Merges what was asked for twice, when extract-all ran out of time to do it. */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const supabase = getServiceSupabase();

  const { data, error } = await supabase
    .from("opportunity_questions")
    .select(FIELDS)
    .eq("opportunity_id", id)
    .eq("org_id", orgId)
    .order("sort_order", { ascending: true, nullsFirst: false });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Our own headings aren't the buyer's. saveQuestions looks after them.
  const items = ((data ?? []) as QuestionFields[]).filter(
    (q) => q.source_document !== PRESET_SOURCE,
  );
  const tidied = await tidyQuestions(items, TIDY_MS);
  if (!tidied) {
    return NextResponse.json({ error: "Not tidied" }, { status: 502 });
  }

  try {
    // An answer the firm has started is never deleted, even if it's a repeat.
    const { counts } = await saveQuestions(supabase, id, orgId, tidied);
    await settleMustHaves(orgId, id).catch((err) =>
      console.error("[must-haves]", err),
    );
    return NextResponse.json({ counts });
  } catch (err) {
    console.error("[questions/tidy]", err);
    return NextResponse.json({ error: "Not tidied" }, { status: 500 });
  }
}
