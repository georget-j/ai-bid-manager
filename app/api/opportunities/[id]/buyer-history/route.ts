import { isRoofingAward, noticeUrl } from "@/lib/buyers-near";
import { roofingFilter } from "@/lib/local-buyers";
import { coreTitle } from "@/lib/procurement/duplicates";
import { isRoofingTender } from "@/lib/response-preset";
import { placeLabel } from "@/lib/procurement/places";
import { NextRequest, NextResponse } from "next/server";
import { getRequestOrgId } from "@/lib/org";
import { visibleTo } from "@/lib/own-jobs";
import { getServiceSupabase } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const orgId = await getRequestOrgId();
  if (!orgId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: opportunityId } = await params;
  const supabase = getServiceSupabase();

  // Get this opportunity's buyer_name
  const { data: opp } = await supabase
    .from("opportunities")
    .select(
      "title, description, buyer_name, buyer_identifier, buyer_region, source_url, cpv_codes",
    )
    .eq("id", opportunityId)
    .or(visibleTo(orgId))
    .maybeSingle();

  if (!opp?.buyer_name) {
    return NextResponse.json({ opportunities: [], stats: null });
  }

  // What else the same buyer has asked for. A roofer only wants the roofing work.
  const roofing = isRoofingTender(opp);
  let query = supabase
    .from("opportunities")
    .select(
      "id, title, lot_titles, status, procurement_stage, value_amount, value_currency, deadline_at, published_at, source_name, source_notice_id, source_url, cpv_codes",
    )
    .eq("buyer_name", opp.buyer_name)
    .neq("id", opportunityId)
    .is("added_by_org_id", null)
    .is("replaced_by", null);
  if (roofing) query = query.or(roofingFilter());
  const { data: related } = await query
    .order("published_at", { ascending: false })
    .limit(50);

  // The same job can be on two sites, or published twice.
  const seen = new Set([coreTitle(opp.title)]);
  const all = (related ?? []).filter((o) => {
    const title = coreTitle(o.title);
    if (seen.has(title) || (roofing && !isRoofingAward(o))) return false;
    seen.add(title);
    return true;
  });

  const stats = {
    total: all.length,
    open: all.filter((o) => o.status === "active").length,
    awarded: all.filter((o) => o.status === "awarded").length,
    closed: all.filter((o) => ["closed", "cancelled"].includes(o.status))
      .length,
    avg_value:
      all.filter((o) => o.value_amount).length > 0
        ? Math.round(
            all
              .filter((o) => o.value_amount)
              .reduce((s, o) => s + (o.value_amount ?? 0), 0) /
              all.filter((o) => o.value_amount).length,
          )
        : null,
    // Most common CPV codes across all their tenders
    top_cpv: (() => {
      const freq = new Map<string, number>();
      for (const o of all) {
        for (const code of (o.cpv_codes as string[]) ?? []) {
          freq.set(code, (freq.get(code) ?? 0) + 1);
        }
      }
      return [...freq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([code]) => code);
    })(),
  };

  return NextResponse.json({
    buyer: {
      name: opp.buyer_name,
      identifier: opp.buyer_identifier,
      region: placeLabel({ region: opp.buyer_region }),
      source_url: opp.source_url,
      cpv_codes: opp.cpv_codes,
    },
    roofing,
    stats,
    // Last 6 recent tenders for the table
    opportunities: all
      .slice(0, 6)
      .map((o) => ({ ...o, source_url: noticeUrl(o) })),
  });
}
