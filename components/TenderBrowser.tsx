// The list of tenders with its filters. /opportunities shows roofing tenders
// with a few simple filters; /all-tenders shows every trade with all of them.

import { LocalOnlyBadge } from "@/components/LocalOnlyBadge";
import { TRADES, tradeSearchPrefix } from "@/lib/trades";
import Link from "next/link";
import { FIND_WORK_TABS, PageTabs } from "@/components/PageTabs";
import { getOrgProfile, listOpportunities } from "@/lib/procurement/data";
import { isOperatorAccount } from "@/lib/admin-auth";
import type { OpportunityRow } from "@/lib/procurement/types";
import { EmailAlerts } from "@/components/EmailAlerts";
import { focusNote } from "@/lib/focus";
import { POSTED_JOB_SOURCE, postedBy } from "@/lib/posted-jobs";
import { tenderFilterFor, whyNot } from "@/lib/firm-jobs";
import { getRequestOrgId } from "@/lib/org";
import { formatDaysLeft, jobDaysLeft } from "@/lib/dates";
import { shortPounds } from "@/lib/money";
import { placeLabel } from "@/lib/procurement/places";

function formatDeadline(deadlineAt: string | null | undefined) {
  if (!deadlineAt) return { label: "No deadline given", urgent: false };
  const days = jobDaysLeft(deadlineAt);
  const date = new Date(deadlineAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  });
  if (days < 0) return { label: `Closed ${date}`, urgent: false };
  if (days > 21) return { label: `Closes ${date}`, urgent: false };
  return { label: `${formatDaysLeft(days)} · ${date}`, urgent: days <= 7 };
}

const STAGE_LABELS: Record<string, string> = {
  planning: "Planning",
  tender: "Tender",
  award: "Award",
  contract: "Contract",
  implementation: "Implementation",
  unknown: "Unknown",
};

// Source connectors (migration 036). Friendly labels for the source filter.
const SOURCE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "find-tender", label: "Find a Tender" },
  { value: "contracts-finder", label: "Contracts Finder" },
  { value: "public-contracts-scotland", label: "Public Contracts Scotland" },
  { value: "sell2wales", label: "Sell2Wales" },
  { value: "procontract", label: "ProContract" },
  { value: "etenders-ni", label: "eTenders NI" },
  { value: "manual-upload", label: "Manual upload" },
];

// One entry per trade, searched by the trade's main CPV code.
const TRADE_OPTIONS = TRADES.map((t) => ({
  value: tradeSearchPrefix(t),
  label: t.label,
}));

// CPV divisions (2-digit prefix) most relevant to UK public-sector SME suppliers.
const SECTOR_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "72", label: "IT services (72)" },
  { value: "48", label: "Software (48)" },
  { value: "30", label: "Computing & office equipment (30)" },
  { value: "64", label: "Telecoms (64)" },
  { value: "79", label: "Business & professional services (79)" },
  { value: "71", label: "Engineering & architecture (71)" },
  { value: "45", label: "Construction (45)" },
  { value: "50", label: "Repair & maintenance (50)" },
  { value: "85", label: "Health & social care (85)" },
  { value: "80", label: "Education & training (80)" },
  { value: "90", label: "Environmental services (90)" },
];

const DEADLINE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "open", label: "Still open" },
  { value: "soon", label: "Closing within 7 days" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "Any deadline" },
];

export type TenderSearchParams = Record<string, string | undefined>;

export async function TenderBrowser({
  params,
  roofingOnly,
}: {
  params: TenderSearchParams;
  roofingOnly: boolean;
}) {
  const basePath = roofingOnly ? "/opportunities" : "/all-tenders";
  const search = params.search ?? "";
  const stage = params.stage ?? "";
  const region = params.region ?? "";
  const buyer = params.buyer ?? "";
  // On Find work, ?posted=1 shows only what customers posted here themselves.
  const posted = roofingOnly && params.posted === "1";
  const source = posted ? POSTED_JOB_SOURCE : (params.source ?? "");
  const sector = params.sector ?? "";
  const valueMin = params.valueMin ?? "";
  const valueMax = params.valueMax ?? "";
  // Default to open tenders so the browse view is relevant out of the box.
  const deadline = params.deadline ?? "open";
  // "Open" means you can still bid. Without this, every closed notice that has no
  // deadline counts as open, and counting them all is too slow for the database.
  const status =
    params.status ||
    (deadline === "open" || deadline === "soon" ? "active" : "");
  const PAGE_SIZE = 50;
  const page = Math.max(1, Number(params.page) || 1);

  let opportunities: OpportunityRow[] = [];
  let total = 0;
  let fetchError: string | null = null;
  const [isOperator, firm] = await Promise.all([
    isOperatorAccount(),
    roofingOnly
      ? getRequestOrgId()
          .then((orgId) => (orgId ? getOrgProfile(orgId) : null))
          .catch(() => null)
      : null,
  ]);

  try {
    const result = await listOpportunities({
      search: search || undefined,
      status: status || undefined,
      stage: stage || undefined,
      region: region || undefined,
      buyer: buyer || undefined,
      source: source || undefined,
      sector: sector || undefined,
      valueMin: valueMin ? Number(valueMin) : undefined,
      valueMax: valueMax ? Number(valueMax) : undefined,
      deadline: deadline === "all" ? undefined : deadline,
      anyOf: roofingOnly ? tenderFilterFor(firm) : undefined,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    });
    opportunities = result.opportunities;
    total = result.total;
  } catch (err) {
    fetchError =
      err instanceof Error ? err.message : "Failed to load opportunities";
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);

  // Preserve active filters when paging.
  function pageHref(targetPage: number): string {
    const qs = new URLSearchParams();
    if (search) qs.set("search", search);
    if (params.status) qs.set("status", params.status);
    if (stage) qs.set("stage", stage);
    if (region) qs.set("region", region);
    if (buyer) qs.set("buyer", buyer);
    if (posted) qs.set("posted", "1");
    else if (source) qs.set("source", source);
    if (sector) qs.set("sector", sector);
    if (valueMin) qs.set("valueMin", valueMin);
    if (valueMax) qs.set("valueMax", valueMax);
    if (deadline && deadline !== "open") qs.set("deadline", deadline);
    if (targetPage > 1) qs.set("page", String(targetPage));
    const s = qs.toString();
    return s ? `${basePath}?${s}` : basePath;
  }

  /** One entry for each filter in use, with a link that takes it off. */
  const applied = [
    { key: "posted", label: posted && "Posted here by customers" },
    { key: "search", label: search && `“${search}”` },
    { key: "region", label: region },
    {
      key: "deadline",
      label:
        deadline !== "open" &&
        DEADLINE_OPTIONS.find((o) => o.value === deadline)?.label,
    },
    { key: "buyer", label: buyer && `Buyer: ${buyer}` },
    {
      key: "valueMin",
      label: valueMin && `From ${shortPounds(Number(valueMin))}`,
    },
    {
      key: "valueMax",
      label: valueMax && `Up to ${shortPounds(Number(valueMax))}`,
    },
  ].flatMap(({ key, label }) => {
    if (!label) return [];
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params))
      if (v && k !== key && k !== "page") qs.set(k, v);
    return [{ key, label, href: `${basePath}?${qs}` }];
  });

  // "open" is the default, so it doesn't count as an active filter.
  const hasFilters = !!(
    search ||
    params.status ||
    stage ||
    region ||
    buyer ||
    source ||
    sector ||
    valueMin ||
    valueMax ||
    (deadline && deadline !== "open")
  );

  const buyerField = (
    <input
      name="buyer"
      defaultValue={buyer}
      placeholder="Buyer…"
      className="input"
      style={{ flex: "0 0 150px" }}
    />
  );
  const valueFields = (
    <>
      <input
        name="valueMin"
        defaultValue={valueMin}
        type="number"
        min="0"
        placeholder="Min £"
        className="input"
        style={{ flex: "0 0 100px" }}
      />
      <input
        name="valueMax"
        defaultValue={valueMax}
        type="number"
        min="0"
        placeholder="Max £"
        className="input"
        style={{ flex: "0 0 100px" }}
      />
    </>
  );

  return (
    <div style={{ maxWidth: 960 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>{roofingOnly ? "Find work" : "All tenders"}</h1>
        <p className="subtitle">
          {roofingOnly ? (
            <>
              Open roofing jobs, soonest deadline first. You can also see{" "}
              <Link
                href="/opportunities?posted=1"
                style={{ color: "var(--accent)" }}
              >
                only jobs customers posted here
              </Link>{" "}
              or{" "}
              <Link href="/local-buyers" style={{ color: "var(--accent)" }}>
                jobs coming up
              </Link>
              .
            </>
          ) : (
            <>
              Public tenders in every trade and sector. For roofing work only,
              go to{" "}
              <Link href="/opportunities" style={{ color: "var(--accent)" }}>
                Find work
              </Link>
              .
            </>
          )}
        </p>
      </div>

      {roofingOnly && <PageTabs tabs={FIND_WORK_TABS} />}

      {/* Filters */}
      <form method="GET" style={{ marginBottom: 20 }}>
        {posted && <input type="hidden" name="posted" value="1" />}
        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            alignItems: "flex-end",
          }}
        >
          <label style={{ flex: "2 1 200px", minWidth: 0 }}>
            <span className="field-label">Words in the title</span>
            <input
              name="search"
              defaultValue={search}
              placeholder="e.g. school"
              className="input"
            />
          </label>
          <label style={{ flex: "1 1 150px" }}>
            <span className="field-label">Area</span>
            <input
              name="region"
              defaultValue={region}
              placeholder="e.g. Kent"
              className="input"
            />
          </label>
          <label style={{ flex: "1 1 150px" }}>
            <span className="field-label">Deadline</span>
            <select name="deadline" defaultValue={deadline} className="input">
              {DEADLINE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {!roofingOnly && (
            <>
              <select
                name="sector"
                defaultValue={sector}
                className="input"
                style={{ flex: "0 0 200px" }}
              >
                <option value="">All trades and sectors</option>
                <optgroup label="Trades">
                  {TRADE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Sectors">
                  {SECTOR_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              </select>
              <select
                name="source"
                defaultValue={source}
                className="input"
                style={{ flex: "0 0 180px" }}
              >
                <option value="">All sources</option>
                {SOURCE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                name="stage"
                defaultValue={stage}
                className="input"
                style={{ flex: "0 0 130px" }}
              >
                <option value="">All stages</option>
                <option value="tender">Tender</option>
                <option value="planning">Planning</option>
                <option value="award">Award</option>
              </select>
              <select
                name="status"
                defaultValue={status}
                className="input"
                style={{ flex: "0 0 130px" }}
              >
                <option value="">Any status</option>
                <option value="active">Active</option>
                <option value="planned">Planned</option>
                <option value="closed">Closed</option>
                <option value="awarded">Awarded</option>
              </select>
            </>
          )}
          {!roofingOnly && buyerField}
          {!roofingOnly && valueFields}
          <button type="submit" className="btn primary">
            {roofingOnly ? "Search" : "Filter"}
          </button>
          {hasFilters && (
            <Link href={basePath} className="btn ghost">
              Clear
            </Link>
          )}
        </div>
        {roofingOnly && (
          <details
            open={!!(buyer || valueMin || valueMax)}
            style={{ marginTop: 10, fontSize: 15 }}
          >
            <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
              Filter by buyer or value
            </summary>
            <div
              style={{
                display: "flex",
                gap: 10,
                flexWrap: "wrap",
                marginTop: 10,
              }}
            >
              {buyerField}
              {valueFields}
            </div>
          </details>
        )}
      </form>

      {applied.length > 0 && (
        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 14,
          }}
        >
          {applied.map((f) => (
            <Link
              key={f.key}
              href={f.href}
              className="chip-link"
              aria-label={`Remove filter: ${f.label}`}
            >
              {f.label} <span aria-hidden>✕</span>
            </Link>
          ))}
        </div>
      )}

      {roofingOnly && <EmailAlerts />}

      {/* Results header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 12,
        }}
      >
        <span style={{ fontSize: 15, color: "var(--muted)" }}>
          {total === 0 || opportunities.length === 0
            ? `No ${roofingOnly ? "jobs" : "tenders"} found`
            : `${status ? "" : "About "}${total.toLocaleString()} ${roofingOnly ? "job" : "tender"}${total === 1 ? "" : "s"}${totalPages > 1 ? ` · showing ${rangeStart.toLocaleString()}–${rangeEnd.toLocaleString()}` : ""}`}
        </span>
        {isOperator && (
          <Link
            href="/sources"
            style={{
              fontSize: 14,
              color: "var(--accent)",
              textDecoration: "none",
            }}
          >
            + Connect a source
          </Link>
        )}
      </div>

      {/* Error state */}
      {fetchError && (
        <div
          className="card card-pad"
          style={{
            background: "var(--danger-tint)",
            border: "1px solid #fca5a5",
            padding: "16px 20px",
            marginBottom: 16,
          }}
        >
          <p style={{ fontSize: 15, color: "var(--danger)" }}>
            We couldn&apos;t load these. Refresh the page to try again.
          </p>
        </div>
      )}

      {/* Empty state */}
      {!fetchError && opportunities.length === 0 && (
        <div
          className="card card-pad"
          style={{ textAlign: "center", padding: "48px 32px" }}
        >
          <p
            style={{
              fontFamily: "var(--font-serif)",
              fontSize: 18,
              color: "var(--ink)",
              marginBottom: 12,
            }}
          >
            {total > 0
              ? "You've gone past the last page."
              : posted
                ? "No customers have a job open here right now."
                : hasFilters
                  ? "No tenders match your filters."
                  : roofingOnly
                    ? "No open roofing tenders right now."
                    : "No tenders yet."}
          </p>
          <p
            style={{
              fontSize: 15,
              color: "var(--muted)",
              lineHeight: 1.6,
              maxWidth: 440,
              margin: "0 auto 20px",
            }}
          >
            {total > 0
              ? "Go back to the start of the list."
              : hasFilters
                ? "Try removing some filters or broadening your search."
                : isOperator
                  ? "Connect a procurement source and run a sync to start seeing live UK tenders here."
                  : "New tenders are added as buyers publish them. Check back soon."}
          </p>
          {total > 0 && (
            <Link href={pageHref(1)} className="btn primary">
              See the first page
            </Link>
          )}
          {total === 0 && !hasFilters && isOperator && (
            <Link href="/sources" className="btn primary">
              Connect a source
            </Link>
          )}
        </div>
      )}

      {/* Opportunity list */}
      {opportunities.length > 0 && (
        <div className="card" style={{ overflow: "hidden" }}>
          {opportunities.map((opp: OpportunityRow, i: number) => {
            const deadline = formatDeadline(opp.deadline_at);
            const value = Number(opp.value_amount)
              ? shortPounds(Number(opp.value_amount))
              : null;
            // Every open job is listed here. Those that plainly don't suit the firm
            // say why, in place of the note.
            const no = firm && whyNot(opp, firm);
            const note = no?.label ?? (roofingOnly ? focusNote(opp) : null);
            return (
              <Link
                key={opp.id}
                href={`/opportunities/${opp.id}`}
                style={{ textDecoration: "none" }}
              >
                <div
                  className="opp-row"
                  style={{
                    padding: "16px 20px",
                    borderBottom:
                      i < opportunities.length - 1
                        ? "1px solid var(--border)"
                        : "none",
                  }}
                >
                  <div className="row-main">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 4,
                        flexWrap: "wrap",
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 500,
                          fontSize: 16,
                          color: "var(--ink)",
                          lineHeight: 1.3,
                        }}
                      >
                        {opp.title}
                      </span>
                      {opp.framework_flag && (
                        <span
                          style={{
                            fontSize: 13,
                            padding: "1px 6px",
                            borderRadius: 999,
                            background: "var(--accent-tint)",
                            color: "var(--accent)",
                            fontWeight: 600,
                            flexShrink: 0,
                          }}
                        >
                          Framework
                        </span>
                      )}
                      <LocalOnlyBadge place={opp.local_only} />
                      {note && (
                        <span
                          style={{
                            fontSize: 13,
                            padding: "1px 6px",
                            borderRadius: 999,
                            background: no
                              ? "var(--border)"
                              : "var(--warn-tint)",
                            color: no ? "var(--ink-2)" : "var(--warn)",
                            fontWeight: 600,
                            flexShrink: 0,
                          }}
                        >
                          {note}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 14, color: "var(--muted)" }}>
                      {[
                        opp.buyer_name,
                        opp.source_name === POSTED_JOB_SOURCE &&
                          `Posted here by ${postedBy(opp.notice_type)}`,
                        opp.region && placeLabel(opp),
                        !roofingOnly &&
                          opp.procurement_stage &&
                          (STAGE_LABELS[opp.procurement_stage] ??
                            opp.procurement_stage),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  <div className="row-side">
                    <b style={value ? undefined : { fontWeight: 400 }}>
                      {value ?? "Value not given"}
                    </b>
                    <span className={deadline.urgent ? "urgent" : undefined}>
                      {deadline.label}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {opportunities.length > 0 && totalPages > 1 && (
        <div
          style={{
            marginTop: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
          }}
        >
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="btn ghost">
              ← Prev
            </Link>
          ) : (
            <span
              className="btn ghost"
              style={{ opacity: 0.4, pointerEvents: "none" }}
            >
              ← Prev
            </span>
          )}
          <span style={{ fontSize: 14, color: "var(--muted)" }}>
            Page {page.toLocaleString()} of {totalPages.toLocaleString()}
          </span>
          {page < totalPages ? (
            <Link href={pageHref(page + 1)} className="btn ghost">
              Next →
            </Link>
          ) : (
            <span
              className="btn ghost"
              style={{ opacity: 0.4, pointerEvents: "none" }}
            >
              Next →
            </span>
          )}
        </div>
      )}

      {roofingOnly && (
        <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 24 }}>
          Want to look further? See{" "}
          <Link href="/more-portals" style={{ color: "var(--accent)" }}>
            other sites with roofing work
          </Link>{" "}
          or{" "}
          <Link href="/all-tenders" style={{ color: "var(--accent)" }}>
            tenders in other trades
          </Link>
          .
        </p>
      )}
    </div>
  );
}
