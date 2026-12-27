import { NextRequest, NextResponse } from "next/server";
import { requirePlan } from "@/lib/billing";
import { getJobPaperwork } from "@/lib/job-paperwork";
import { getRequestOrgId } from "@/lib/org";
import { getOpportunity, getOrgProfile } from "@/lib/procurement/data";
import { quoteGaps } from "@/lib/quote";
import { generateQuoteDocx } from "@/lib/quote-docx";
import { jobSafetyBody } from "@/lib/safety-body";
import { planGaps, planTitle } from "@/lib/safety-plan";
import { generateSafetyPlanDocx } from "@/lib/safety-plan-docx";
import { getDocTheme } from "@/lib/supplier-pack/data";

interface Params {
  params: Promise<{ id: string }>;
}

/** The Word file: ?file=quote or ?file=safety-plan. */
export async function GET(request: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const denied = await requirePlan(request, orgId);
  if (denied) return denied;

  const { id } = await params;
  const [job, profile, theme, paperwork] = await Promise.all([
    getOpportunity(id),
    getOrgProfile(orgId),
    getDocTheme(orgId),
    getJobPaperwork(orgId, id),
  ]);
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const refuse = (error: string) =>
    NextResponse.json({ error }, { status: 409 });
  if (!profile?.name?.trim()) {
    return refuse("Add your business name in My business first.");
  }

  const kind = job.own_job?.kind ?? null;
  const { quote, safety_plan: plan } = paperwork;
  let file: ArrayBuffer;
  let title: string;
  switch (request.nextUrl.searchParams.get("file")) {
    case "quote": {
      const gaps = quote ? quoteGaps(quote) : ["Write the quote first."];
      if (!quote || gaps.length > 0) return refuse(gaps[0]);
      file = await generateQuoteDocx({ job: job.title, quote, profile, theme });
      title = "quote";
      break;
    }
    case "safety-plan": {
      const gaps = plan ? planGaps(plan) : ["Fill in the plan first."];
      if (!plan || gaps.length > 0) return refuse(gaps[0]);
      file = await generateSafetyPlanDocx({
        job: {
          title: job.title,
          customer: job.buyer_name,
          place: job.region,
          contact: job.own_job?.contact ?? null,
          kind,
          safetyBody: jobSafetyBody(job.region, profile),
        },
        plan,
        firm: profile.name,
        theme,
      });
      title = planTitle(kind);
      break;
    }
    default:
      return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const name = `${title} ${job.title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return new NextResponse(file, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${name}.docx"`,
      "Cache-Control": "no-store",
    },
  });
}
