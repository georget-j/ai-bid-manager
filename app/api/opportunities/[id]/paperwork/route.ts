import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { saveJobPaperwork } from "@/lib/job-paperwork";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity, markBidStarted } from "@/lib/procurement/data";
import { QuoteSchema } from "@/lib/quote";
import { SafetyPlanSchema } from "@/lib/safety-plan";

interface Params {
  params: Promise<{ id: string }>;
}

const PaperworkSchema = z.union([
  z.strictObject({ quote: QuoteSchema }),
  z.strictObject({ safety_plan: SafetyPlanSchema }),
]);

/** The message from whichever of the two was sent, not "Invalid input". */
function problem(body: unknown): string {
  const sent = body as { quote?: unknown; safety_plan?: unknown } | null;
  const result = sent?.quote
    ? QuoteSchema.safeParse(sent.quote)
    : SafetyPlanSchema.safeParse(sent?.safety_plan);
  return result.error?.issues[0].message ?? "That didn't save. Try again.";
}

/** Saves the quote or the safety plan for a job. */
export async function PUT(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const body: unknown = await request.json().catch(() => null);
  const parsed = PaperworkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: problem(body) }, { status: 400 });
  }
  if (!(await getOpportunity(id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    await saveJobPaperwork(orgId, id, parsed.data);
  } catch (err) {
    console.error("[paperwork]", err);
    return NextResponse.json(
      { error: "That didn't save. Try again." },
      { status: 500 },
    );
  }
  if ("quote" in parsed.data) await markBidStarted(id, orgId);
  return NextResponse.json({ ok: true });
}
