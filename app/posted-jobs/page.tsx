import { requireOperatorPage } from "@/lib/admin-auth";
import {
  CUSTOMER_KINDS,
  isOver,
  jobFacts,
  thingsToCheck,
} from "@/lib/posted-jobs";
import { countOthersFrom, jobsToCheck } from "@/lib/posted-jobs-store";
import { PRODUCT_NAME } from "@/lib/product";
import { Decide } from "./Decide";

export const dynamic = "force-dynamic";

export const metadata = { title: `Jobs to check | ${PRODUCT_NAME}` };

/** Operators read each job a customer posts before roofers see it. */
export default async function PostedJobsPage() {
  await requireOperatorPage("/posted-jobs");
  const rows = await Promise.all(
    (await jobsToCheck()).map(async (row) => ({
      row,
      warnings: thingsToCheck(row.job, await countOthersFrom(row)),
    })),
  );
  return (
    <div style={{ maxWidth: 760 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>Jobs to check</h1>
        <p className="subtitle">
          Roofers can&apos;t see these yet. Ring the number, check the address
          on a map, and look the organisation up if there is one.
        </p>
      </div>
      {rows.length === 0 && (
        <p className="card card-pad">Nothing is waiting.</p>
      )}
      {rows.map(({ row, warnings }) => {
        const { job } = row;
        const kind = CUSTOMER_KINDS.find((k) => k.key === job.kind);
        return (
          <article
            key={row.id}
            className="card card-pad"
            style={{ marginBottom: 20 }}
          >
            <h2 style={{ fontSize: 20, marginBottom: 12 }}>{job.title}</h2>
            {warnings.length > 0 && (
              <ul className="how-to" style={{ color: "var(--warn)" }}>
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            {isOver(row.prices_by) && (
              <p style={{ color: "var(--warn)", marginBottom: 0 }}>
                The date they wanted prices by has passed. If you show it to
                roofers now, they get a week to reply.
              </p>
            )}
            <dl className="facts" style={{ marginTop: 14 }}>
              <div>
                <dt>Posted by</dt>
                <dd>
                  {job.name}, {job.organisation || kind?.label.toLowerCase()}
                </dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>
                  <a href={`tel:${job.phone.replace(/[^\d+]/g, "")}`}>
                    {job.phone}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd style={{ overflowWrap: "anywhere" }}>{job.email}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${job.address} ${job.town} ${job.postcode}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {job.address}, {job.town} {job.postcode}
                  </a>
                </dd>
              </div>
              {jobFacts(job).map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
            <p style={{ whiteSpace: "pre-wrap" }}>{job.work}</p>
            {row.files.map((f) => (
              <div key={f.id}>
                <a
                  href={`/api/opportunities/${row.id}/job-files/${f.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "var(--accent)" }}
                >
                  {f.name}
                </a>
              </div>
            ))}
            <Decide id={row.id} />
          </article>
        );
      })}
    </div>
  );
}
