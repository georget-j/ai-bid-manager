// "Closing soonest" on the home page: open roofing tenders by deadline, plus any
// grant applications the business has started that are nearly due.
// Server component; data assembled in app/home-data.ts.

import Link from "next/link";
import { LocalOnlyBadge } from "@/components/LocalOnlyBadge";
import type { ClosingItem } from "./home-data";
import { formatDaysLeft } from "@/lib/dates";

export function HomeClosing({ items }: { items: ClosingItem[] | null }) {
  // Nothing due → no section at all; only a failed query earns fallback copy.
  if (items !== null && items.length === 0) return null;

  return (
    <section style={{ marginBottom: 36 }}>
      <h2 className="section-title">Closing soonest</h2>
      {items === null ? (
        <div className="card card-pad">
          <p style={{ fontSize: 15, color: "var(--muted)", lineHeight: 1.5 }}>
            We couldn&apos;t check your deadlines just now — refresh the page to
            try again.
          </p>
        </div>
      ) : (
        <div className="card" style={{ overflow: "hidden" }}>
          {items.map((item) => (
            <Link key={item.href} href={item.href} className="row-link">
              {item.kind === "grant" && (
                <span className="badge accent">Grant</span>
              )}
              <span className="row-main">
                <span className="row-title">{item.title}</span>
                {item.from && <div className="row-meta">{item.from}</div>}
                <LocalOnlyBadge place={item.localOnly} />
              </span>
              <span className="row-side">
                <span className={item.daysLeft <= 7 ? "urgent" : undefined}>
                  {formatDaysLeft(item.daysLeft)}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
