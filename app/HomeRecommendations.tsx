// The "Best for you" list on the home page: name, buyer, deadline, how well it
// fits and one reason.
// Server component; the data is assembled in app/home-data.ts.

import Link from "next/link";
import type { RecommendedItem } from "./home-data";
import { daysUntil, formatDaysLeft } from "@/lib/dates";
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
            fontSize: 12,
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
          <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
            We couldn&apos;t load these just now — refresh the page to try
            again.
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="card card-pad">
          <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
            Nothing suits you right now. New jobs arrive every day.
          </p>
          <Link
            href="/opportunities"
            style={{
              fontSize: 13,
              color: "var(--accent)",
              textDecoration: "none",
            }}
          >
            See all open jobs →
          </Link>
        </div>
      ) : (
        <div className="card" style={{ overflow: "hidden" }}>
          {items.map((item, i) => {
            const days =
              item.deadlineAt != null ? daysUntil(item.deadlineAt) : null;
            const fit = fitLabel(item.action);
            return (
              <div
                key={item.id}
                style={{
                  padding: "12px 16px",
                  borderBottom:
                    i < items.length - 1 ? "1px solid var(--border)" : "none",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 10,
                  }}
                >
                  <Link
                    href={item.href}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 13.5,
                      fontWeight: 500,
                      color: "var(--ink)",
                      textDecoration: "none",
                      display: "block",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {item.title}
                  </Link>
                  {fit && (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: fit.color,
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                      }}
                    >
                      {fit.label}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--muted)",
                    marginTop: 2,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.from ?? "Unknown"}
                  {days !== null && (
                    <>
                      {" · "}
                      <span
                        style={{
                          color: days <= 7 ? "#dc2626" : "var(--muted)",
                        }}
                      >
                        {formatDaysLeft(days)}
                      </span>
                    </>
                  )}
                </div>
                {item.reason && (
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--muted)",
                      marginTop: 3,
                      lineHeight: 1.45,
                      overflow: "hidden",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                    }}
                  >
                    {item.reason}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
