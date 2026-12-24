// "Carry on" on the home page: the bids this firm is part way through.

import Link from "next/link";
import type { CurrentBid } from "./home-data";
import { formatNext } from "@/lib/bid-dates";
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
            href={`/opportunities/${bid.id}/rfp`}
            className="row-link"
          >
            <span className="row-main">
              <span className="row-title">{bid.title}</span>
              {bid.from && <div className="row-meta">{bid.from}</div>}
              {bid.next && (
                <div className="row-meta">
                  <span
                    className={
                      bid.next.days === null || bid.next.days <= 7
                        ? "urgent"
                        : undefined
                    }
                  >
                    {formatNext(bid.next)}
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
