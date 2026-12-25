import { NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase";
import { isJobDate, nextDate, nextJobDate, ukDay } from "@/lib/bid-dates";
import { getMyTasks } from "@/lib/bid-team-store";
import { getBidDates } from "@/lib/bid-dates-store";
import { checkMustHaves, type MustHaveRow } from "@/lib/must-haves";
import { getOrgProfile } from "@/lib/procurement/data";
import { isAwarded } from "@/lib/bid-results";
import { POSTED_JOB_SOURCE } from "@/lib/posted-jobs";
import { getCustomerNews } from "@/lib/posted-jobs-store";

export async function GET() {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json(
      {
        error:
          "Could not determine your organisation — try signing out and back in.",
      },
      { status: 401 },
    );
  }

  const supabase = getServiceSupabase();

  // Fetch pipeline items joined with opportunity data
  const { data, error } = await supabase
    .from("bid_pipeline")
    .select(
      `
      *,
      opportunity:opportunities (
        id, title, buyer_name, region, deadline_at, value_amount,
        value_currency, procurement_stage, status, own_job, source_name,
        replaced_reason
      )
    `,
    )
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch pipeline: ${error.message}` },
      { status: 500 },
    );
  }

  const oppIds = (data ?? [])
    .map((item) => item.opportunity_id as string)
    .filter(Boolean);

  if (oppIds.length === 0) {
    return NextResponse.json({
      items: [],
      totals: { questions: 0, answered: 0, matrices: 0 },
    });
  }

  // What each bid needs next, all read at once
  const [{ data: qRows }, { data: mRows }, dates, profile, news, tasks] =
    await Promise.all([
      supabase
        .from("opportunity_questions")
        .select(
          "id, opportunity_id, answer_status, question_class, must_haves, must_answers",
        )
        .eq("org_id", orgId)
        .in("opportunity_id", oppIds)
        // As on the bid's own page, so both say the same about must-haves.
        .order("sort_order", { ascending: true, nullsFirst: false }),
      supabase
        .from("compliance_matrices")
        .select("opportunity_id, id")
        .eq("org_id", orgId)
        .in("opportunity_id", oppIds),
      // My bids is still useful without its dates.
      getBidDates(orgId, oppIds).catch((err) => {
        console.error("[dates]", err);
        return null;
      }),
      getOrgProfile(orgId).catch(() => null),
      getCustomerNews(orgId).catch((err) => {
        console.error("[posted-jobs]", err);
        return [];
      }),
      getMyTasks(orgId, oppIds).catch((err) => {
        console.error("[bid-team]", err);
        return new Map<string, string>();
      }),
    ]);
  const today = ukDay();

  // Aggregate question counts by opportunity
  const questionMap = new Map<string, { total: number; answered: number }>();
  const mustHaveMap = new Map<string, MustHaveRow[]>();
  for (const q of qRows ?? []) {
    const oId = q.opportunity_id as string;
    if (q.must_haves) {
      mustHaveMap.set(oId, [...(mustHaveMap.get(oId) ?? []), q as MustHaveRow]);
    }
    // The buyer's instructions need no answer.
    if (q.question_class === "guidance") continue;
    const entry = questionMap.get(oId) ?? { total: 0, answered: 0 };
    entry.total++;
    // "Done" as on the answer page: the firm has read it and said so.
    if (q.answer_status === "approved") entry.answered++;
    questionMap.set(oId, entry);
  }

  // Aggregate matrix IDs by opportunity
  const matrixMap = new Map<string, string[]>();
  for (const m of mRows ?? []) {
    const oId = m.opportunity_id as string;
    if (!oId) continue;
    const list = matrixMap.get(oId) ?? [];
    list.push(m.id as string);
    matrixMap.set(oId, list);
  }

  // Enrich pipeline items
  const items = (data ?? []).map((item) => {
    const qData = questionMap.get(item.opportunity_id as string);
    const mIds = matrixMap.get(item.opportunity_id as string) ?? [];
    // A bid written for a client isn't about this firm's own cover.
    const mustHaves = item.client_id
      ? null
      : checkMustHaves(
          mustHaveMap.get(item.opportunity_id as string) ?? [],
          profile,
          { today, deadline: item.opportunity?.deadline_at ?? null },
        );
    const jobDates = dates?.get(item.opportunity_id as string) ?? [];
    return {
      ...item,
      opportunity: item.opportunity && {
        ...item.opportunity,
        awarded: isAwarded(item.opportunity),
        posted: item.opportunity.source_name === POSTED_JOB_SOURCE,
      },
      next_date: (item.status === "won" ? nextJobDate : nextDate)(
        jobDates,
        today,
      ),
      has_customer_details: news.some((n) => n.job_id === item.opportunity_id),
      // When the dates can't be read, don't ask for them again.
      has_job_dates: !dates || jobDates.some(isJobDate),
      short_count: (mustHaves ?? []).filter((m) => m.status === "short").length,
      my_tasks: tasks.get(item.opportunity_id as string) ?? null,
      question_count: qData?.total ?? 0,
      answered_count: qData?.answered ?? 0,
      matrix_count: mIds.length,
      first_matrix_id: mIds[0] ?? null,
    };
  });

  // Aggregate totals across all pipeline items
  const totals = items.reduce(
    (acc, item) => ({
      questions: acc.questions + item.question_count,
      answered: acc.answered + item.answered_count,
      matrices: acc.matrices + item.matrix_count,
    }),
    { questions: 0, answered: 0, matrices: 0 },
  );

  return NextResponse.json({ items, totals });
}
