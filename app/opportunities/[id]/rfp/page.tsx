import { placeLabel } from "@/lib/procurement/places";
import { notFound } from "next/navigation";
import { buyerRoute } from "@/lib/buyer-sites";
import { getOpportunity, getOrgProfile } from "@/lib/procurement/data";
import {
  collectTenderDocuments,
  namedFiles,
} from "@/lib/procurement/documents";
import { signUpDetails } from "@/lib/sign-up-details";
import { getSupplierPack } from "@/lib/supplier-pack/data";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";
import { settleMustHaves } from "@/lib/must-haves-store";
import { getBidTeam } from "@/lib/bid-team-store";
import { getRequestOrgId } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase-service";
import { OpportunityTabs } from "../OpportunityTabs";
import { RFPWorkflow } from "./RFPWorkflow";
import { canDownload } from "@/lib/billing";
import type { NormalizedDocument } from "@/lib/procurement/types";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function RFPResponsePage({ params }: PageProps) {
  const { id } = await params;

  const [opp, orgId] = await Promise.all([
    getOpportunity(id),
    getRequestOrgId(),
  ]);

  if (!opp) notFound();

  const listed = (opp.documents ?? []) as NormalizedDocument[];
  const route = buyerRoute(opp);
  const [profile, pack] = orgId
    ? await Promise.all([getOrgProfile(orgId), getSupplierPack(orgId)])
    : [null, EMPTY_PACK];

  // Fetch question counts for initial render
  let initialCounts = { requirements: 0, questions: 0, guidance: 0, total: 0 };
  let uploads: string[] = [];
  let shownJobs: string[] = [];
  let forClient = false;
  /** Anything to write answers from, beyond the details on My business. */
  let hasProof = true;
  /** When the firm last added something its answers are written from. */
  let detailsAt: string | null = null;
  if (orgId) {
    const supabase = getServiceSupabase();
    const [
      { data: questions },
      { data: files },
      { data: bid },
      { data: newest, count },
      { data: saved },
    ] = await Promise.all([
      supabase
        .from("opportunity_questions")
        .select("question_class")
        .eq("opportunity_id", id)
        .eq("org_id", orgId),
      supabase
        .from("org_tender_documents")
        .select("title")
        .eq("opportunity_id", id)
        .eq("org_id", orgId)
        .order("created_at"),
      supabase
        .from("bid_pipeline")
        .select("client_id, shown_jobs")
        .eq("opportunity_id", id)
        .eq("org_id", orgId)
        .maybeSingle(),
      supabase
        .from("documents")
        .select("created_at", { count: "exact" })
        .eq("org_id", orgId)
        .eq("collection", "main")
        .order("created_at", { ascending: false })
        .limit(1),
      supabase
        .from("supplier_packs")
        .select("updated_at")
        .eq("org_id", orgId)
        .maybeSingle(),
      // My business may have changed since the tender was read.
      settleMustHaves(orgId, id).catch((err) =>
        console.error("[must-haves]", err),
      ),
    ]);
    shownJobs = bid?.shown_jobs ?? [];
    forClient = Boolean(bid?.client_id);
    hasProof = forClient || count !== 0 || pack.past_jobs.length > 0;
    detailsAt =
      [newest?.[0]?.created_at, saved?.updated_at, profile?.updated_at]
        .filter((t): t is string => Boolean(t))
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
    uploads = (files ?? []).map((f) => f.title ?? "Unnamed file");

    if (questions) {
      initialCounts = {
        requirements: questions.filter(
          (q) => q.question_class === "requirement",
        ).length,
        questions: questions.filter((q) => q.question_class === "question")
          .length,
        guidance: questions.filter((q) => q.question_class === "guidance")
          .length,
        total: questions.length,
      };
    }
  }

  return (
    <div style={{ maxWidth: 860 }}>
      <OpportunityTabs id={id} />
      <RFPWorkflow
        opp={{
          id: opp.id,
          title: opp.title,
          buyer_name: opp.buyer_name ?? null,
          buyer_region: placeLabel({ region: opp.buyer_region }),
          description: opp.description ?? null,
          source_url: opp.source_url ?? null,
          value_amount: opp.value_amount ? Number(opp.value_amount) : null,
          value_currency: opp.value_currency ?? null,
          deadline_at: opp.deadline_at ?? null,
          contract_start_at: opp.contract_start_at ?? null,
          contract_end_at: opp.contract_end_at ?? null,
          notice_type: opp.notice_type ?? null,
          procurement_stage: opp.procurement_stage ?? "unknown",
          status: opp.status ?? "unknown",
          cpv_codes: opp.cpv_codes ?? [],
          framework_flag: opp.framework_flag ?? false,
          own: Boolean(opp.added_by_org_id),
        }}
        initialDocs={collectTenderDocuments(opp)}
        buyerSite={
          route && {
            route,
            joined:
              route.kind === "site" &&
              pack.list_progress[route.accountKey] === "joined",
            details: signUpDetails(profile),
            files: namedFiles(listed),
          }
        }
        initialUploads={uploads}
        // A bid for a client can't show the firm's own jobs.
        pastJobs={forClient ? null : pack.past_jobs}
        initialShownJobs={shownJobs}
        hasProof={hasProof}
        detailsAt={detailsAt}
        initialCounts={initialCounts}
        canDownload={await canDownload(orgId)}
        initialTeam={orgId ? await getBidTeam(orgId, id) : null}
      />
    </div>
  );
}
