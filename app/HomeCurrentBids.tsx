// "Carry on" on the home page: the bids this firm is part way through, and
// jobs it has won with a date coming up.

import Link from "next/link";
import type { CurrentBid } from "./home-data";
import { formatNext, formatNextJobDate } from "@/lib/bid-dates";
import { formatDaysLeft } from "@/lib/dates";

export function HomeCurrentBids({ bids }: { bids: CurrentBid[] }) {
  if (bids.length === 0) return null;
  return (
    <section style={{ marginBottom: 36 }}>
      <h2 className="section-title">Carry on</h2>
      <div className="card" style={{ overflow: "hidden" }}>
        {bids.map((bid) => (
          <Link
            key={bid.id}
            href={`/opportunities/${bid.id}${bid.won || bid.onJobPage ? "" : "/rfp"}`}
            className="row-link"
          >
            <span className="row-main">
              <span className="row-title">{bid.title}</span>
              {bid.from && <div className="row-meta">{bid.from}</div>}
              {bid.tasks && (
                <div className="row-meta" style={{ color: "var(--ink)" }}>
                  <b>{bid.tasks}</b>
                </div>
              )}
              {bid.next && (
                <div className="row-meta">
                  <span
                    className={
                      bid.next.days === null || bid.next.days <= 7
                        ? "urgent"
                        : undefined
                    }
                  >
                    {bid.won
                      ? formatNextJobDate(bid.next)
                      : formatNext(bid.next)}
                  </span>
                </div>
              )}
            </span>
            {bid.daysLeft !== null && (
              <span className="row-side">
                <span className={bid.daysLeft <= 7 ? "urgent" : undefined}>
                  {formatDaysLeft(bid.daysLeft)}
                </span>
              </span>
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}
