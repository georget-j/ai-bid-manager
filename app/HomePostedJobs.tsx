// On the home page, because nothing is emailed: customers who have given this firm
// their details, and, for operators, posted jobs waiting to be checked.

import Link from "next/link";
import { getRequestOrgId } from "@/lib/org";
import { countJobsToCheck, getCustomerNews } from "@/lib/posted-jobs-store";

export async function HomePostedJobs({ isOperator }: { isOperator: boolean }) {
  const failed = (err: unknown) => {
    console.error("[posted-jobs]", err);
    return null;
  };
  const orgId = await getRequestOrgId().catch(() => null);
  const [news, waiting] = await Promise.all([
    orgId ? getCustomerNews(orgId).catch(failed) : null,
    isOperator ? countJobsToCheck().catch(failed) : null,
  ]);
  const shared = (news ?? []).filter((n) => !n.closed);
  if (shared.length === 0 && !waiting) return null;
  return (
    <section className="card" style={{ marginBottom: 36, overflow: "hidden" }}>
      {!!waiting && (
        <Link href="/posted-jobs" className="row-link">
          <span className="row-title">
            {waiting === 1
              ? "1 posted job is waiting to be checked"
              : `${waiting} posted jobs are waiting to be checked`}
          </span>
        </Link>
      )}
      {shared.map((n) => (
        <Link
          key={n.job_id}
          href={`/opportunities/${n.job_id}`}
          className="row-link"
        >
          <span className="row-main">
            <span className="row-title">{n.title}</span>
            <div className="row-meta">
              The customer has shared their details with you. Give them a ring.
            </div>
          </span>
        </Link>
      ))}
    </section>
  );
}
