import { daysUntil, formatDaysLeft } from "@/lib/dates";
import { isInPlaces, placeLabel } from "@/lib/procurement/places";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buyerRoute } from "@/lib/buyer-sites";
import { canDownload } from "@/lib/billing";
import { getJobPaperwork, getLast } from "@/lib/job-paperwork";
import { getOpportunity, getOrgProfile } from "@/lib/procurement/data";
import { startQuote } from "@/lib/quote";
import { EMPTY_PLAN } from "@/lib/safety-plan";
import {
  feedbackRights,
  isAwarded,
  type BidResult,
  type LastTime,
} from "@/lib/bid-results";
import { getLastTime } from "@/lib/bid-results-store";
import { ukDay } from "@/lib/bid-dates";
import { getBidDates } from "@/lib/bid-dates-store";
import { getSupplierPack } from "@/lib/supplier-pack/data";
import { getRequestOrgId } from "@/lib/org";
import { ownJobLabel, toOwnJobForm, type OwnJobDetails } from "@/lib/own-jobs";
import { POSTED_JOB_SOURCE, postedBy } from "@/lib/posted-jobs";
import { getServiceSupabase } from "@/lib/supabase-service";
import { OpportunityActions } from "./OpportunityActions";
import { OwnJobActions } from "./OwnJobActions";
import { PostedJobPanel } from "./PostedJobPanel";
import { QuoteEditor } from "./QuoteEditor";
import { SafetyPlanEditor } from "./SafetyPlanEditor";
import { OpportunityTabs } from "./OpportunityTabs";
import { OpportunityInsights } from "./OpportunityInsights";
import { BidDates } from "./BidDates";
import {
  AddToPastJobs,
  DidYouWin,
  LastTimeWithBuyer,
  LostBid,
} from "./BidOutcome";
import { BidTeamTools } from "./BidTeamTools";
import { OpportunityLifecycle } from "./OpportunityLifecycle";
import type { NormalizedLot, OpportunityRow } from "@/lib/procurement/types";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

function formatValue(amount: number | null | undefined, currency = "GBP") {
  if (!amount) return null;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: currency || "GBP",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Long notices open with their first sentences; the rest is one tap away. */
const LEAD_LENGTH = 450;

function splitLead(text: string): [string, string] {
  if (text.length < LEAD_LENGTH * 1.5) return [text, ""];
  const end = text.slice(LEAD_LENGTH).search(/[.!?]\s|\n/);
  if (end < 0) return [text, ""];
  const cut = LEAD_LENGTH + end + 1;
  return [text.slice(0, cut).trim(), text.slice(cut).trim()];
}

const REPLACED_TEXT = {
  updated:
    "The buyer has published a newer notice for this tender. The deadline or requirements may have changed, or it may have been cancelled.",
  awarded: "The buyer has announced the result of this tender.",
  duplicate: "This tender is also listed with fuller details.",
};

const STAGE_LABELS: Record<string, string> = {
  planning: "Planning notice",
  tender: "Contract notice",
  award: "Award notice",
  contract: "Contract",
  implementation: "Implementation",
  unknown: "Unknown",
};

const STATUS_STYLES: Record<
  string,
  { label: string; color: string; bg: string }
> = {
  active: {
    label: "Active",
    color: "var(--success)",
    bg: "var(--success-tint)",
  },
  planned: { label: "Planned", color: "var(--warn)", bg: "var(--warn-tint)" },
  closed: { label: "Closed", color: "var(--muted)", bg: "var(--bg-tint)" },
  awarded: {
    label: "Awarded",
    color: "var(--accent)",
    bg: "var(--accent-tint)",
  },
  cancelled: {
    label: "Cancelled",
    color: "var(--danger)",
    bg: "var(--danger-tint)",
  },
  unknown: { label: "Unknown", color: "var(--muted)", bg: "var(--bg-tint)" },
};

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (!value) return null;
  return (
    <div
      style={{
        display: "flex",
        gap: 16,
        padding: "10px 0",
        borderBottom: "1px solid var(--border)",
        fontSize: 15,
      }}
    >
      <span style={{ width: 180, flexShrink: 0, color: "var(--muted)" }}>
        {label}
      </span>
      <span style={{ color: "var(--ink)", flex: 1 }}>{value}</span>
    </div>
  );
}

/** The quote and safety plan, or what a new one starts with. */
async function loadPaperwork(
  opp: OpportunityRow,
  orgId: string,
  own: OwnJobDetails | null | undefined,
) {
  const [saved, profile, allowed, lastQuote, lastPlan] = await Promise.all([
    getJobPaperwork(orgId, opp.id),
    getOrgProfile(orgId),
    canDownload(orgId),
    own ? getLast("quote", orgId, opp.id) : null,
    getLast("safety_plan", orgId, opp.id),
  ]);
  return {
    quote:
      saved.quote ??
      (own
        ? startQuote({
            job: {
              buyer: opp.buyer_name ?? "",
              place: opp.region ?? "",
              kind: own.kind,
            },
            vatNumber: profile?.vat_number ?? null,
            last: lastQuote,
          })
        : null),
    plan: saved.safety_plan ?? EMPTY_PLAN,
    lastPlan,
    firmReady: Boolean(
      profile?.name?.trim() && profile.registered_address?.line1,
    ),
    locked: !allowed,
  };
}

/** Who won, from this notice or the award that replaced it. */
async function findWinners(opp: OpportunityRow): Promise<string[]> {
  if (opp.winners?.length) return opp.winners;
  if (opp.replaced_reason !== "awarded" || !opp.replaced_by) return [];
  return (await getOpportunity(opp.replaced_by))?.winners ?? [];
}

/** What the past jobs form starts with. The firm checks it before it's saved. */
async function loadPastJob(opp: OpportunityRow, orgId: string) {
  const [pack, dates] = await Promise.all([
    getSupplierPack(orgId),
    getBidDates(orgId, [opp.id]),
  ]);
  const finish = (dates.get(opp.id) ?? []).find((d) => d.kind === "finish");
  const finished = finish?.on_date && finish.on_date <= ukDay();
  return {
    added: pack.past_jobs.some((job) => job.id === opp.id),
    job: {
      work: opp.title.slice(0, 300),
      client: (opp.buyer_name ?? "").slice(0, 200),
      // A notice gives the buyer's estimate, so only the firm's own figure is used.
      value: opp.added_by_org_id
        ? (formatValue(Number(opp.value_amount) || null) ?? "")
        : "",
      finished: finished
        ? new Date(`${finish.on_date}T00:00:00Z`).toLocaleDateString("en-GB", {
            timeZone: "UTC",
            month: "long",
            year: "numeric",
          })
        : "",
    },
  };
}

export default async function OpportunityDetailPage({ params }: PageProps) {
  const { id } = await params;

  const [opp, orgId] = await Promise.all([
    getOpportunity(id),
    getRequestOrgId(),
  ]);

  if (!opp) notFound();
  const buyerPlace = placeLabel({
    region: opp.buyer_region,
    source_name: opp.source_name,
  });

  let started = false;
  let hasFiles = false;
  let stage: string | null = null;
  let result: BidResult | null = null;
  let forClient = false;
  /** The bid has been won or lost. */
  let over = false;
  let last: LastTime | null = null;
  if (orgId) {
    const rowsIn = (table: "opportunity_questions" | "org_tender_documents") =>
      getServiceSupabase()
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq("opportunity_id", id)
        .eq("org_id", orgId);
    const [questions, files, bid] = await Promise.all([
      rowsIn("opportunity_questions"),
      rowsIn("org_tender_documents"),
      getServiceSupabase()
        .from("bid_pipeline")
        .select("status, client_id, result")
        .eq("opportunity_id", id)
        .eq("org_id", orgId)
        .maybeSingle(),
    ]);
    started = (questions.count ?? 0) > 0;
    hasFiles = (files.count ?? 0) > 0;
    stage = bid.data?.status ?? null;
    result = (bid.data?.result as BidResult | null) ?? null;
    forClient = Boolean(bid.data?.client_id);
    over = stage === "won" || stage === "lost";
    if (!over && stage !== "submitted" && stage !== "no-bid" && !forClient) {
      // The job is still worth reading without it.
      last = await getLastTime(orgId, id, opp.buyer_name).catch((err) => {
        console.error("[result]", err);
        return null;
      });
    }
  }

  /** Set when the firm added this job itself, so there is no notice. */
  const own = opp.added_by_org_id ? opp.own_job : null;
  /** A customer posted it here, so there is no notice and no buyer's site. */
  const posted = opp.source_name === POSTED_JOB_SOURCE;
  // A tender from Find work needs a safety plan only once it's won.
  const paperwork =
    orgId && (own || stage === "won")
      ? await loadPaperwork(opp, orgId, own)
      : null;
  const winners =
    stage === "submitted" || stage === "lost" ? await findWinners(opp) : [];
  const firm =
    orgId && stage === "lost" && !forClient ? await getOrgProfile(orgId) : null;
  const pastJob =
    orgId && stage === "won" && !forClient
      ? await loadPastJob(opp, orgId)
      : null;
  const noticeDay = (iso: string | null | undefined) =>
    iso ? ukDay(new Date(iso)) : "";
  const route = buyerRoute(opp);
  const status = STATUS_STYLES[opp.status] ?? STATUS_STYLES.unknown;
  const ownTime = own ? toOwnJobForm(opp).deadlineTime : "";
  const days = opp.deadline_at ? daysUntil(opp.deadline_at) : null;
  const [lead, rest] = splitLead(opp.description ?? "");
  const lots = (opp.lots ?? []) as NormalizedLot[];

  return (
    <div style={{ maxWidth: 840 }}>
      {/* Back */}
      <Link
        href={own || over ? "/pipeline" : "/opportunities"}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: 15,
          color: "var(--muted)",
          textDecoration: "none",
          marginBottom: 20,
        }}
      >
        ← {own || over ? "My bids" : "Find work"}
      </Link>

      {opp.replaced_by && opp.replaced_reason && (
        <p
          role="status"
          className="card card-pad"
          style={{ fontSize: 16, marginBottom: 20 }}
        >
          {REPLACED_TEXT[opp.replaced_reason]}{" "}
          <Link
            href={`/opportunities/${opp.replaced_by}`}
            style={{ color: "var(--accent)" }}
          >
            {opp.replaced_reason === "awarded"
              ? "See the award"
              : "Open that notice"}
          </Link>
        </p>
      )}

      {/* Tab navigation */}
      {!posted && <OpportunityTabs id={id} />}

      {/* Header */}
      <div className="card card-pad" style={{ marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 16,
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1
              style={{
                fontSize: 24,
                fontFamily: "var(--font-serif)",
                lineHeight: 1.25,
                marginBottom: 8,
              }}
            >
              {opp.title}
            </h1>
            {opp.buyer_name && (
              <p style={{ fontSize: 16, color: "var(--ink-2)" }}>
                {opp.buyer_name}
                {buyerPlace ? ` · ${buyerPlace}` : ""}{" "}
                {!own && !posted && (
                  <Link
                    href={`/opportunities/${opp.id}/buyer`}
                    style={{ fontSize: 15, color: "var(--accent)" }}
                  >
                    About this buyer
                  </Link>
                )}
              </p>
            )}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: 8,
              flexShrink: 0,
            }}
          >
            {opp.status !== "active" && (
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  padding: "4px 12px",
                  borderRadius: 999,
                  background: status.bg,
                  color: status.color,
                }}
              >
                {status.label}
              </span>
            )}
            {opp.framework_flag && (
              <span
                style={{
                  fontSize: 14,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "var(--accent-tint)",
                  color: "var(--accent)",
                  fontWeight: 600,
                }}
              >
                Framework
              </span>
            )}
          </div>
        </div>

        {/* The facts that decide whether it's worth reading on */}
        <dl className="facts">
          <div>
            <dt>Deadline</dt>
            <dd
              style={{
                color: days !== null && days <= 7 ? "var(--danger)" : undefined,
              }}
            >
              {days === null
                ? "Not given"
                : `${formatDate(opp.deadline_at)}${ownTime && `, ${ownTime}`} (${formatDaysLeft(days).toLowerCase()})`}
            </dd>
          </div>
          <div>
            <dt>Value</dt>
            <dd>
              {formatValue(
                Number(opp.value_amount) || null,
                opp.value_currency ?? "GBP",
              ) ?? "Not given"}
            </dd>
          </div>
          <div>
            <dt>Where</dt>
            <dd>{placeLabel(opp) || "Not given"}</dd>
          </div>
          {route && (
            <div>
              <dt>Documents</dt>
              <dd style={{ overflowWrap: "anywhere" }}>
                {route.kind === "site"
                  ? `On ${route.name}. You need ${route.free ? "a free" : "an"} account.`
                  : route.kind === "email"
                    ? "Bids go by email"
                    : `On ${route.host}`}
              </dd>
            </div>
          )}
          {posted && (
            <div>
              <dt>Posted here</dt>
              <dd>By {postedBy(opp.notice_type)}</dd>
            </div>
          )}
          {own && (
            <div>
              <dt>How it came to you</dt>
              <dd>{own.framework ?? ownJobLabel(own)}</dd>
            </div>
          )}
          {own?.contact && (
            <div>
              <dt>Contact</dt>
              <dd style={{ overflowWrap: "anywhere" }}>{own.contact}</dd>
            </div>
          )}
        </dl>

        {/* Actions */}
        {own ? (
          <OwnJobActions
            jobId={opp.id}
            started={started}
            hasFiles={hasFiles}
            over={over}
          />
        ) : (
          !over &&
          !posted && (
            <OpportunityActions
              opportunityId={opp.id}
              started={started}
              sourceUrl={opp.source_url}
            />
          )
        )}
      </div>

      {posted && <PostedJobPanel jobId={opp.id} orgId={orgId} />}

      {/* After the bid has gone */}
      {stage === "submitted" && !posted && (
        <DidYouWin
          opportunityId={opp.id}
          announced={isAwarded(opp)}
          winners={winners}
        />
      )}
      {stage === "lost" && !posted && (
        <LostBid
          opportunityId={opp.id}
          job={{
            title: opp.title,
            buyer: opp.buyer_name,
            firm: firm?.name ?? null,
          }}
          saved={result}
          winners={winners}
          rights={
            own ? null : feedbackRights(isInPlaces(opp, ["Scotland"]) === true)
          }
        />
      )}
      {stage === "won" && (
        <div style={{ marginBottom: 16 }}>
          <BidDates
            key="won"
            opportunityId={opp.id}
            won={{
              suggested: {
                start: noticeDay(opp.contract_start_at),
                finish: noticeDay(opp.contract_end_at),
              },
              hasAnswers: started,
            }}
          />
        </div>
      )}
      {pastJob && (
        <AddToPastJobs
          opportunityId={opp.id}
          job={pastJob.job}
          added={pastJob.added}
        />
      )}
      {last && <LastTimeWithBuyer last={last} />}

      {paperwork?.quote && own && (
        <QuoteEditor
          opportunityId={opp.id}
          initial={paperwork.quote}
          kind={own.kind}
          firmReady={paperwork.firmReady}
          locked={paperwork.locked}
        />
      )}
      {paperwork && (
        <SafetyPlanEditor
          opportunityId={opp.id}
          initial={paperwork.plan}
          last={paperwork.lastPlan}
          kind={own?.kind ?? null}
          locked={paperwork.locked}
        />
      )}

      {/* Site visits and the like, once the firm is interested */}
      {(stage || started) && stage !== "won" && stage !== "lost" && (
        <div style={{ marginBottom: 16 }}>
          <BidDates opportunityId={opp.id} />
        </div>
      )}

      {/* Description */}
      {opp.description && !posted && (
        <div className="card card-pad" style={{ marginBottom: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            What the job is
          </div>
          <p
            style={{
              fontSize: 16,
              lineHeight: 1.7,
              color: "var(--ink-2)",
              whiteSpace: "pre-wrap",
            }}
          >
            {lead}
          </p>
          {rest && (
            <details style={{ marginTop: 10 }}>
              <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
                Read the rest
              </summary>
              <p
                style={{
                  fontSize: 16,
                  lineHeight: 1.7,
                  color: "var(--ink-2)",
                  whiteSpace: "pre-wrap",
                  marginTop: 10,
                }}
              >
                {rest}
              </p>
            </details>
          )}
        </div>
      )}

      {/* AI tender brief (derived, org-scoped — never written to the catalog) */}
      {!posted && <OpportunityInsights opportunityId={opp.id} />}

      {/* Lots */}
      {lots.length > 0 && (
        <div className="card card-pad" style={{ marginBottom: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 12 }}>
            Parts you can bid for ({lots.length})
          </div>
          {lots.map((lot, i) => (
            <div
              key={lot.id ?? i}
              style={{
                padding: "12px 0",
                borderBottom:
                  i < lots.length - 1 ? "1px solid var(--border)" : "none",
              }}
            >
              <p style={{ fontWeight: 500, fontSize: 15, marginBottom: 4 }}>
                {lot.title ?? `Part ${i + 1}`}
              </p>
              {lot.description && lot.description !== opp.description && (
                <p
                  style={{
                    fontSize: 15,
                    color: "var(--muted)",
                    marginBottom: 4,
                  }}
                >
                  {lot.description}
                </p>
              )}
              {lot.valueAmount && (
                <p style={{ fontSize: 14, color: "var(--muted)" }}>
                  {formatValue(lot.valueAmount, lot.valueCurrency ?? "GBP")}
                  {lot.deadlineAt
                    ? ` · Deadline ${formatDate(lot.deadlineAt)}`
                    : ""}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Procurement details */}
      {!own && !posted && (
        <details className="card fold">
          <summary>Full notice details</summary>
          <div className="fold-body">
            <Row label="Buyer" value={opp.buyer_name} />
            <Row label="Buyer identifier" value={opp.buyer_identifier} />
            <Row label="Where" value={placeLabel(opp)} />
            <Row
              label="Stage"
              value={
                STAGE_LABELS[opp.procurement_stage] ?? opp.procurement_stage
              }
            />
            <Row label="Status" value={status.label} />
            <Row
              label="Contract value"
              value={formatValue(
                Number(opp.value_amount) || null,
                opp.value_currency ?? "GBP",
              )}
            />
            <Row label="Framework" value={opp.framework_flag ? "Yes" : null} />
            <Row
              label="CPV codes"
              value={opp.cpv_codes?.length ? opp.cpv_codes.join(", ") : null}
            />
            <Row label="Published" value={formatDate(opp.published_at)} />
            <Row label="Deadline" value={formatDate(opp.deadline_at)} />
            <Row
              label="Contract start"
              value={formatDate(opp.contract_start_at)}
            />
            <Row label="Contract end" value={formatDate(opp.contract_end_at)} />
            <Row label="Source" value={opp.source_name} />
            <Row label="Notice ID" value={opp.source_notice_id} />
            {opp.submission_url && (
              <Row
                label="Submission link"
                value={
                  route && route.kind !== "email" ? (
                    <a
                      href={route.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "var(--accent)" }}
                    >
                      {route.link}
                    </a>
                  ) : (
                    opp.submission_url
                  )
                }
              />
            )}
            <div style={{ height: 20 }} />
            {/* Find a Tender's record of each notice about this contract */}
            <OpportunityLifecycle opportunityId={opp.id} />
            <BidTeamTools opportunityId={opp.id} opportunityTitle={opp.title} />
          </div>
        </details>
      )}
    </div>
  );
}
