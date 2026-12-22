// Home — answers "what should I do next?" for a roofing firm.
// Server component; all data is assembled in parallel by app/home-data.ts and every
// section degrades to fallback copy on failure rather than crashing the page.

import Link from "next/link";
import { getHomeData, type SourceStatus } from "./home-data";
import { HomeSetupChecklist } from "./HomeSetupChecklist";
import { HomeRecommendations } from "./HomeRecommendations";
import { HomeClosing } from "./HomeClosing";

export const dynamic = "force-dynamic";

function KpiTile({
  label,
  value,
  linkHref,
  linkLabel,
}: {
  label: string;
  value: number | null;
  linkHref: string;
  linkLabel: string;
}) {
  return (
    <div className="kpi">
      <div className="eyebrow">{label}</div>
      <div className="kpi-value">
        {value !== null ? value.toLocaleString() : "—"}
      </div>
      <div className="kpi-sub">
        <Link
          href={linkHref}
          style={{
            color: "var(--accent)",
            textDecoration: "none",
            fontSize: 12,
          }}
        >
          {linkLabel} →
        </Link>
      </div>
    </div>
  );
}

function SourceCards({ sources }: { sources: SourceStatus[] }) {
  return (
    <section style={{ marginBottom: 36 }}>
      <div
        className="section-title"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span>Data sources</span>
        <Link
          href="/sources"
          style={{
            fontSize: 12,
            color: "var(--accent)",
            textDecoration: "none",
            fontWeight: 400,
          }}
        >
          Manage →
        </Link>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
          gap: 10,
        }}
      >
        {sources.map((src) => {
          const hasError = Boolean(src.last_error);
          const synced = Boolean(src.last_successful_sync_at);
          const statusColor = !src.enabled
            ? "var(--muted)"
            : hasError
              ? "#dc2626"
              : synced
                ? "var(--success)"
                : "var(--muted)";
          const statusLabel = !src.enabled
            ? "Disabled"
            : hasError
              ? "Error"
              : synced
                ? "OK"
                : "Never synced";
          return (
            <div
              key={src.name}
              className="card"
              style={{ padding: "12px 14px" }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--ink)",
                  marginBottom: 4,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {src.display_name}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 11,
                  color: statusColor,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: statusColor,
                    flexShrink: 0,
                    display: "inline-block",
                  }}
                />
                {statusLabel}
              </div>
              {src.last_successful_sync_at && (
                <div
                  style={{
                    fontSize: 10.5,
                    color: "var(--muted)",
                    marginTop: 2,
                  }}
                >
                  {new Date(src.last_successful_sync_at).toLocaleDateString(
                    "en-GB",
                    { day: "numeric", month: "short" },
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default async function HomePage() {
  const data = await getHomeData();

  return (
    <div style={{ maxWidth: 900 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>Win council roofing work</h1>
        <p className="subtitle">
          Find open roofing tenders from councils, schools and housing
          associations, and get help writing the response.
        </p>
        <Link
          href="/opportunities"
          className="btn primary"
          style={{ marginTop: 8 }}
        >
          See open roofing tenders
        </Link>
      </div>

      <div
        className="kpi-grid"
        style={{
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          marginBottom: 36,
        }}
      >
        <KpiTile
          label="Open roofing tenders"
          value={data.counts.openTenders}
          linkHref="/opportunities"
          linkLabel="Browse"
        />
        <KpiTile
          label="New alerts this week"
          value={data.counts.matchesThisWeek}
          linkHref="/alerts"
          linkLabel="See alerts"
        />
        <KpiTile
          label="My documents"
          value={data.counts.evidenceDocs}
          linkHref="/documents"
          linkLabel="Add more"
        />
      </div>

      {/* Derived checklist, hides itself once everything is done */}
      <HomeSetupChecklist setup={data.setup} />

      <HomeClosing items={data.closing} />

      <section style={{ marginBottom: 36 }}>
        <HomeRecommendations
          heading="Matched to you"
          items={data.recommendations}
          hasProfile={data.hasProfile}
          seeAllHref="/my-opportunities"
          browseHref="/opportunities"
          browseLabel="Browse roofing tenders"
        />
      </section>

      {/* Operator-only: source sync status */}
      {data.isOperator && data.sources && data.sources.length > 0 && (
        <SourceCards sources={data.sources} />
      )}
    </div>
  );
}
