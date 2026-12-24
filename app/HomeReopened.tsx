// "Open again" on the home page: supplier lists near the firm that were closed and
// now take applications. A list leaves once the firm marks it as applied.

import Link from "next/link";
import { formatDaysLeft, daysUntil } from "@/lib/dates";
import type { Portal } from "@/lib/portals";

export function HomeReopened({ lists }: { lists: Portal[] }) {
  if (lists.length === 0) return null;
  return (
    <section style={{ marginBottom: 36 }}>
      <h2 className="section-title">Supplier lists open again</h2>
      <div className="card" style={{ overflow: "hidden" }}>
        {lists.map((list) => {
          const days = list.round_closes_on
            ? daysUntil(`${list.round_closes_on}T00:00:00Z`)
            : null;
          return (
            <Link key={list.url} href="/supplier-lists" className="row-link">
              <span className="row-main">
                <span className="row-title">{list.name}</span>
                <div className="row-meta">{list.area}</div>
              </span>
              {days !== null && (
                <span className="row-side">
                  <span className={days <= 7 ? "urgent" : undefined}>
                    {formatDaysLeft(days)}
                  </span>
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
