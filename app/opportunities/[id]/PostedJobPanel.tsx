import { isGuest } from "@/lib/guest";
import Link from "next/link";
import { PlanPrompt } from "@/components/PlanPrompt";
import { canDownload } from "@/lib/billing";
import { ukDay } from "@/lib/bid-dates";
import {
  coverProblem,
  EMPTY_OFFER,
  isOver,
  isSealed,
  jobFacts,
} from "@/lib/posted-jobs";
import {
  describeFirm,
  getOwnOffer,
  getPostedJob,
  type PostedJobRow,
} from "@/lib/posted-jobs-store";
import { getAuthUser } from "@/lib/supabase-server";
import { OfferForm } from "./OfferForm";

/** The job, its photos and files, and the firm's price, on a job a customer posted here. */
export async function PostedJobPanel({
  jobId,
  orgId,
}: {
  jobId: string;
  orgId: string | null;
}) {
  const row = await getPostedJob(jobId);
  if (!row) return null;
  const offer = orgId ? await getOwnOffer(jobId, orgId) : null;
  const src = (id: string) => `/api/opportunities/${jobId}/job-files/${id}`;
  const photos = row.files.filter((f) => f.kind === "photo");
  const pdfs = row.files.filter((f) => f.kind === "pdf");
  const { job } = row;

  return (
    <>
      {offer?.shared_at && (
        <div className="card card-pad" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: 19, marginBottom: 12 }}>
            {offer.chosen_at
              ? "They chose you"
              : "They've shared their details with you"}
          </h2>
          <dl className="facts" style={{ margin: 0 }}>
            <div>
              <dt>Ask for</dt>
              <dd>{job.name}</dd>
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
              <dd style={{ overflowWrap: "anywhere" }}>
                <a href={`mailto:${job.email}`}>{job.email}</a>
              </dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd>
                {job.address}, {job.town} {job.postcode}
              </dd>
            </div>
          </dl>
        </div>
      )}

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="eyebrow" style={{ marginBottom: 10 }}>
          What the job is
        </div>
        <p
          style={{
            whiteSpace: "pre-wrap",
            lineHeight: 1.7,
            color: "var(--ink-2)",
            marginBottom: 18,
          }}
        >
          {job.work}
        </p>
        <dl className="facts" style={{ margin: 0 }}>
          {jobFacts(job).map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {(photos.length > 0 || pdfs.length > 0) && (
        <div className="card card-pad" style={{ marginBottom: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            From the customer
          </div>
          <div className="job-photos">
            {photos.map((f) => (
              <a key={f.id} href={src(f.id)} target="_blank">
                {/* Private, so it can't go through the image optimiser. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src(f.id)} alt={f.name} />
              </a>
            ))}
          </div>
          {pdfs.map((f) => (
            <p key={f.id} style={{ margin: "10px 0 0" }}>
              <a href={src(f.id)} style={{ color: "var(--accent)" }}>
                {f.name}
              </a>
            </p>
          ))}
        </div>
      )}

      <PriceIt row={row} orgId={orgId} />
    </>
  );
}

async function PriceIt({
  row,
  orgId,
}: {
  row: PostedJobRow;
  orgId: string | null;
}) {
  const here = `/opportunities/${row.id}`;
  const [offer, firm, user, paid] = await Promise.all([
    orgId ? getOwnOffer(row.id, orgId) : null,
    orgId ? describeFirm(orgId) : null,
    getAuthUser(),
    canDownload(orgId),
  ]);
  const card = (children: React.ReactNode) => (
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <h2 style={{ fontSize: 19, marginBottom: 8 }}>
        {offer ? "Your reply" : "Send your price"}
      </h2>
      {children}
    </div>
  );

  if (row.status !== "live" || isOver(row.prices_by)) {
    if (offer?.chosen_at) return null;
    return card(
      <p style={{ margin: 0 }}>
        {row.status === "chosen"
          ? "The customer chose another firm."
          : row.status === "live"
            ? offer
              ? "The date for prices has passed. The customer has yours and is deciding."
              : "The date for prices has passed."
            : "The customer has closed this job."}
      </p>,
    );
  }
  if (!user || isGuest(user)) {
    return card(
      <>
        <p style={{ marginBottom: 14 }}>
          The customer needs to know who you are, so create a free account
          first. Anything you&apos;ve already added comes with you.
        </p>
        <Link
          href={`/login?new=1&next=${encodeURIComponent(here)}`}
          className="btn primary"
        >
          Create an account
        </Link>
      </>,
    );
  }
  if (!firm) {
    return card(
      <>
        <p style={{ marginBottom: 14 }}>
          Add your firm&apos;s name so the customer knows who you are.
        </p>
        <Link href="/profile" className="btn primary">
          Add your details
        </Link>
      </>,
    );
  }
  if (!paid) return card(<PlanPrompt what="reply" returnTo={here} />);

  const short = coverProblem(firm, row.job.cover, ukDay());
  return card(
    <OfferForm
      jobId={row.id}
      initial={offer?.offer ?? { ...EMPTY_OFFER, email: user.email ?? "" }}
      sent={Boolean(offer)}
      sealed={isSealed(row.job.kind)}
      warning={
        short
          ? `They asked for at least £${row.job.cover.toLocaleString("en-GB")} of public liability cover, and they'll see this about yours: “${short}”.`
          : null
      }
    />,
  );
}
