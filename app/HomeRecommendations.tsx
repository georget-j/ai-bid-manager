// The "Best for you" list on the home page: name, buyer, deadline, how well it
// fits and one reason.
// Server component; the data is assembled in app/home-data.ts.

import Link from "next/link";
import { LocalOnlyBadge } from "@/components/LocalOnlyBadge";
import type { RecommendedItem } from "./home-data";
import { formatDaysLeft, jobDaysLeft } from "@/lib/dates";
import { fitLabel } from "@/lib/fit-labels";

/** Only shown once the firm has a profile, because matching needs one. */
export function HomeRecommendations({
  items,
}: {
  /** null = the query failed; [] = nothing matched. */
  items: RecommendedItem[] | null;
}) {
  return (
    <div>
      <div
        className="section-title"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span>Best for you</span>
        <Link
          href="/my-opportunities"
          style={{
            fontSize: 14,
            color: "var(--accent)",
            textDecoration: "none",
            fontWeight: 400,
          }}
        >
          See all →
        </Link>
      </div>

      {items === null ? (
        <div className="card card-pad">
          <p style={{ fontSize: 15, color: "var(--muted)", lineHeight: 1.5 }}>
            We couldn&apos;t load these just now — refresh the page to try
            again.
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="card card-pad">
          <p style={{ fontSize: 15, color: "var(--muted)", lineHeight: 1.5 }}>
            Nothing suits you right now. New jobs arrive every day.
          </p>
          <Link
            href="/opportunities"
            style={{
              fontSize: 15,
              color: "var(--accent)",
              textDecoration: "none",
            }}
          >
            See all open jobs →
          </Link>
        </div>
      ) : (
        <div className="card" style={{ overflow: "hidden" }}>
          {items.map((item) => {
            const days = item.deadlineAt ? jobDaysLeft(item.deadlineAt) : null;
            const fit = fitLabel(item.action);
            return (
              <Link key={item.id} href={item.href} className="row-link">
                <span className="row-main">
                  <span className="row-title">{item.title}</span>
                  <div className="row-meta">
                    {[item.from, item.reason].filter(Boolean).join(" · ")}
                  </div>
                  <LocalOnlyBadge place={item.localOnly} />
                </span>
                <span className="row-side">
                  {fit && <b style={{ color: fit.color }}>{fit.label}</b>}
                  {days !== null && (
                    <span className={days <= 7 ? "urgent" : undefined}>
                      {formatDaysLeft(days)}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
