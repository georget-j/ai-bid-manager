// Home — answers "what should I do next?" for a roofing firm.
// Server component; all data is assembled in parallel by app/home-data.ts and every
// section degrades to fallback copy on failure rather than crashing the page.

import Link from "next/link";
import { getHomeData, type SourceStatus } from "./home-data";
import { HomeSetupChecklist } from "./HomeSetupChecklist";
import { HomeRecommendations } from "./HomeRecommendations";
import { ReadJobs } from "./ReadJobs";
import { HomeCurrentBids } from "./HomeCurrentBids";
import { HomeReopened } from "./HomeReopened";
import { HomeClosing } from "./HomeClosing";
import { HomePostedJobs } from "./HomePostedJobs";

export const dynamic = "force-dynamic";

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
            fontSize: 14,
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
              ? "var(--danger)"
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
                  fontSize: 14,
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
                  fontSize: 14,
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
                    fontSize: 13,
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
          {data.openTenders
            ? `See ${data.openTenders} open roofing jobs`
            : "See open roofing jobs"}
        </Link>
      </div>

      <HomePostedJobs isOperator={data.isOperator} />
      <HomeCurrentBids bids={data.currentBids} />
      <HomeReopened lists={data.reopened} />

      {/* Hides itself once everything is done */}
      <HomeSetupChecklist setup={data.setup} />

      {data.hasProfile && (
        <section style={{ marginBottom: 36 }}>
          <HomeRecommendations items={data.recommendations} />
          {data.unreadJobs && <ReadJobs />}
        </section>
      )}

      <HomeClosing items={data.closing} />

      <p style={{ fontSize: 15, color: "var(--muted)" }}>
        Need a roofer yourself?{" "}
        <Link href="/post-a-job" style={{ color: "var(--accent)" }}>
          Post a job for free
        </Link>
        .
      </p>

      {/* Operator-only: source sync status */}
      {data.isOperator && data.sources && data.sources.length > 0 && (
        <SourceCards sources={data.sources} />
      )}
    </div>
  );
}
