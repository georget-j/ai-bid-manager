// A must-have the firm has shouldn't have to be written out again as a requirement.
// This writes the short reply and marks it as done, and takes it back if the firm
// turns out not to have it.

import { ukDay } from "@/lib/bid-dates";
import {
  checkMustHaves,
  meetsAll,
  requirementStatement,
  type CheckedMustHave,
  type MustHaveRow,
} from "@/lib/must-haves";
import { getOpportunity, getOrgProfile } from "@/lib/procurement/data";
import { getServiceSupabase } from "@/lib/supabase-service";

interface Row extends MustHaveRow {
  question_text: string;
  question_class: string;
  ai_draft: string | null;
  answer_status: string;
  updated_at: string;
}

export interface MustHaveCheck {
  /** Null when the tender hasn't been read for them, or the bid is for a client. */
  items: CheckedMustHave[] | null;
  bid: { id: string; status: string } | null;
}

export interface ReplyChange {
  id: string;
  updated_at: string;
  fields: { ai_draft: string | null; answer_status: string };
}

/** Which replies to write or take back. Never touches what the firm has written. */
export function planReplies(
  rows: Row[],
  items: CheckedMustHave[],
): ReplyChange[] {
  return rows.flatMap((row) => {
    if (row.question_class !== "requirement") return [];
    const statement = requirementStatement(row);
    if (!statement) return [];
    const draft = row.ai_draft?.trim() ?? "";
    const has = meetsAll(row, items);
    const change = (fields: ReplyChange["fields"]) => [
      { id: row.id, updated_at: row.updated_at, fields },
    ];
    if (has && draft === "") {
      return change({ ai_draft: statement, answer_status: "approved" });
    }
    if (!has && draft === statement) {
      return change({ ai_draft: null, answer_status: "unanswered" });
    }
    return [];
  });
}

/** What the tender says the firm must have, against what the firm has. */
export async function settleMustHaves(
  orgId: string,
  opportunityId: string,
): Promise<MustHaveCheck> {
  const supabase = getServiceSupabase();
  const [opp, profile, questions, bid] = await Promise.all([
    getOpportunity(opportunityId),
    getOrgProfile(orgId),
    supabase
      .from("opportunity_questions")
      .select(
        "id, question_text, question_class, ai_draft, answer_status, updated_at, must_haves, must_answers",
      )
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId)
      .order("sort_order", { ascending: true, nullsFirst: false }),
    supabase
      .from("bid_pipeline")
      .select("id, status, client_id")
      .eq("opportunity_id", opportunityId)
      .eq("org_id", orgId)
      .maybeSingle(),
  ]);
  if (questions.error) throw new Error(questions.error.message);
  // Without this, a client's bid could be answered with the firm's own cover.
  if (bid.error) throw new Error(bid.error.message);

  const rows = (questions.data ?? []) as Row[];
  // A bid written for a client isn't about this firm's own cover.
  const items = bid.data?.client_id
    ? null
    : checkMustHaves(rows, profile, {
        today: ukDay(),
        deadline: opp?.deadline_at ?? null,
      });

  if (items) {
    const saved = await Promise.all(
      planReplies(rows, items).map(({ id, updated_at, fields }) =>
        supabase
          .from("opportunity_questions")
          .update({
            ...fields,
            confidence_level: null,
            confidence_score: null,
            confidence_reason: null,
            citations: null,
            signed_off_by: null,
            signed_off_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .eq("org_id", orgId)
          // Someone may have started writing it. Theirs stays.
          .eq("updated_at", updated_at),
      ),
    );
    const failed = saved.find((s) => s.error);
    if (failed?.error) throw new Error(failed.error.message);
  }

  return {
    items,
    bid: bid.data ? { id: bid.data.id, status: bid.data.status } : null,
  };
}

/** For a draft to use: what the firm said yes to on this bid. */
export function confirmedFacts(items: CheckedMustHave[] | null): string {
  const yes = (items ?? []).filter((i) => i.answer === "yes");
  return yes.length > 0
    ? `Confirmed by the business for this bid: ${yes.map((i) => i.label).join("; ")}.`
    : "";
}
