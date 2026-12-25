import { isGuest } from "@/lib/guest";
import { NextResponse } from "next/server";
import * as z from "zod";
import { getServiceSupabase } from "@/lib/supabase";
import { getRequestOrgId } from "@/lib/org";
import { getRoutingConfig } from "@/lib/routing";
import { logReviewAction } from "@/lib/audit";
import { reviewMessage } from "@/lib/email-alerts/messages";
import { emailSettings, sendEmail } from "@/lib/email-alerts/send";
import { emailTokenFor, reviewerFor } from "@/lib/reviewers";
import { getAuthUser } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
  item: z.string().min(1),
  why_it_matters: z.string().optional(),
  owner_topic: z.string().min(1),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const user = await getAuthUser();
  if (isGuest(user)) {
    return NextResponse.json(
      { error: "Guest workspaces cannot send email notifications" },
      { status: 403 },
    );
  }

  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let item: string, whyItMatters: string | undefined, ownerTopic: string;
  try {
    const body = await req.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 },
      );
    }
    item = parsed.data.item;
    whyItMatters = parsed.data.why_it_matters;
    ownerTopic = parsed.data.owner_topic;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const supabase = getServiceSupabase();

  // Org-scoped via the parent query (queries.org_id) — cross-org ids 404.
  const { data: reviewRequest, error: rrError } = await supabase
    .from("review_requests")
    .select("id, query_id, topic, assigned_to, queries!inner(org_id)")
    .eq("id", id)
    .eq("queries.org_id", orgId)
    .single();

  if (rrError || !reviewRequest) {
    return NextResponse.json(
      { error: "Review request not found" },
      { status: 404 },
    );
  }

  const { data: queryData } = await supabase
    .from("queries")
    .select("query_text, rfp_context")
    .eq("id", reviewRequest.query_id)
    .eq("org_id", orgId)
    .single();

  const routingConfig = await getRoutingConfig(ownerTopic);
  const person = await reviewerFor(orgId, routingConfig?.owner_email);
  const token = person ? await emailTokenFor(orgId, person) : null;
  const settings = emailSettings();
  if (!person || !token || !settings || process.env.DEMO_MODE === "true") {
    return NextResponse.json(
      {
        error:
          "We can't email your team about this yet. Tell them yourself for now.",
      },
      { status: 422 },
    );
  }

  const rfpTitle =
    ((queryData?.rfp_context as Record<string, unknown> | null)
      ?.rfp_title as string) ?? "Your response";
  const failed = await sendEmail(
    settings,
    person,
    reviewMessage({
      subject: `Something is needed for ${rfpTitle}`,
      heading: "Something is needed for a response",
      parts: [
        ["For", rfpTitle],
        ["What's needed", item],
        ["Why", whyItMatters ?? ""],
        ["Question", queryData?.query_text ?? ""],
      ],
      link: `${settings.appUrl}/review/${id}`,
      linkLabel: "Open the answer",
      appUrl: settings.appUrl,
      token,
    }),
    { token },
  );
  if (failed) {
    return NextResponse.json(
      { error: "We couldn't send that email. Try again in a minute." },
      { status: 502 },
    );
  }

  await logReviewAction(id, "system", "info_requested", {
    team: ownerTopic,
    item,
    to: person,
  });
  return NextResponse.json({ success: true, notified_email: person });
}
