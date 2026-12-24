import Link from "next/link";
import { notFound } from "next/navigation";
import { getRequestOrgId } from "@/lib/org";
import { EMPTY_OWN_JOB, toOwnJobForm } from "@/lib/own-jobs";
import { getOpportunity, getOrgProfile } from "@/lib/procurement/data";
import { PRODUCT_NAME } from "@/lib/product";
import { OwnJobEditor } from "./OwnJobEditor";

export const dynamic = "force-dynamic";

export const metadata = { title: `Add a job | ${PRODUCT_NAME}` };

/** Add a job that isn't on Find work, or change one with ?job=. */
export default async function AddJobPage({
  searchParams,
}: {
  searchParams: Promise<{ job?: string }>;
}) {
  const { job: id } = await searchParams;
  const orgId = await getRequestOrgId();
  const [job, profile] = await Promise.all([
    id ? getOpportunity(id) : null,
    orgId ? getOrgProfile(orgId) : null,
  ]);
  // A public notice can't be changed.
  if (id && !job?.added_by_org_id) notFound();

  return (
    <div style={{ maxWidth: 680 }}>
      <Link
        href={job ? `/opportunities/${job.id}` : "/pipeline"}
        style={{
          display: "inline-block",
          fontSize: 15,
          color: "var(--muted)",
          textDecoration: "none",
          marginBottom: 20,
        }}
      >
        ← {job ? "Back to the job" : "My bids"}
      </Link>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>{job ? "Change the job" : "Add a job"}</h1>
        {!job && (
          <p className="subtitle">
            For work you&apos;ve been invited to price or tender for. We&apos;ll
            help you write a quote, a safety plan or a full answer. Only your
            firm can see it.
          </p>
        )}
      </div>
      <OwnJobEditor
        jobId={job?.id ?? null}
        initial={job ? toOwnJobForm(job) : EMPTY_OWN_JOB}
        frameworks={(profile?.frameworks ?? []).map((f) => f.name)}
      />
    </div>
  );
}
