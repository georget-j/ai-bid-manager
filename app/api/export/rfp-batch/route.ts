import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { requireAuth } from "@/lib/admin-auth";
import { requirePlan } from "@/lib/billing";
import { generateResponseDocx } from "@/lib/export-response-docx";
import { hasGaps } from "@/lib/opportunity-answers";
import { getRequestOrgId } from "@/lib/org";
import { getOrgProfile } from "@/lib/procurement/data";
import { coverFacts } from "@/lib/profile-facts";
import { checkRateLimit } from "@/lib/rate-limit";
import { getDocTheme } from "@/lib/supplier-pack/data";

const FormExportSchema = z.object({
  title: z.string(),
  /** The version to send: answers only. Otherwise a working copy with notes. */
  forBuyer: z.boolean(),
  items: z
    .array(
      z.object({
        section: z.string(),
        question: z.string(),
        question_class: z.enum(["question", "requirement", "guidance"]),
        word_limit: z.number().nullable().optional(),
        page_limit: z.number().nullable().optional(),
        char_limit: z.number().nullable().optional(),
        weighting: z.string().nullable().optional(),
        answer: z.string(),
        to_add: z.array(z.string()).optional(),
      }),
    )
    .min(1),
});

// The Word file for a buyer's own form that the firm uploaded.
export async function POST(request: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  const orgId = await getRequestOrgId();
  const unpaid = await requirePlan(request, orgId);
  if (unpaid) return unpaid;
  const limited = await checkRateLimit(request, "export");
  if (limited) return limited;
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = FormExportSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { title, forBuyer } = parsed.data;
  // The buyer never sees a question we skipped, or a gap we left.
  const items = forBuyer
    ? parsed.data.items.filter((i) => i.answer.trim())
    : parsed.data.items;
  if (items.length === 0) {
    return NextResponse.json(
      { error: "Write at least one answer first." },
      { status: 400 },
    );
  }
  if (forBuyer && items.some((i) => hasGaps(i.answer))) {
    return NextResponse.json(
      { error: "Fill in the parts marked [ADD: …] first." },
      { status: 409 },
    );
  }

  try {
    const [profile, theme] = await Promise.all([
      getOrgProfile(orgId),
      getDocTheme(orgId),
    ]);
    const buffer = await generateResponseDocx(
      { title, buyer_name: null, is_form: true },
      profile?.name?.trim() || "Our business",
      items.map((item, i) => ({
        id: String(i),
        question_text: item.question,
        section_ref: item.section || null,
        question_class: item.question_class,
        sort_order: i,
        word_limit: item.word_limit ?? null,
        page_limit: item.page_limit,
        char_limit: item.char_limit,
        weighting: item.weighting,
        to_add: item.to_add,
        ai_draft: item.answer,
        answer_status: !item.answer.trim()
          ? "unanswered"
          : hasGaps(item.answer)
            ? "needs-review"
            : "written",
      })),
      null,
      forBuyer,
      coverFacts(profile),
      theme,
    );

    return new Response(buffer, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": 'attachment; filename="answers.docx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[export/rfp-batch]", err);
    return NextResponse.json(
      { error: "We couldn't make the file. Please try again." },
      { status: 500 },
    );
  }
}
