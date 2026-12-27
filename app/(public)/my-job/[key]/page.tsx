import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CopyValue } from "@/components/CopyValue";
import { ukDay } from "@/lib/bid-dates";
import {
  isOver,
  isSealed,
  jobFacts,
  LEASEHOLDERS,
  offerTotals,
} from "@/lib/posted-jobs";
import {
  getJobByKey,
  getOffers,
  type PostedJobRow,
} from "@/lib/posted-jobs-store";
import { PRODUCT_NAME } from "@/lib/product";
import { JobActions } from "./JobActions";
import { Replies, type Reply } from "./Replies";

export const dynamic = "force-dynamic";

export const metadata = {
  title: `Your roofing job | ${PRODUCT_NAME}`,
  robots: { index: false },
  // The address of this page is the way in, so don't pass it on to other sites.
  referrer: "no-referrer",
};

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    timeZone: "Europe/London",
    weekday: "long",
    day: "numeric",
    month: "long",
  });

function where(row: PostedJobRow, over: boolean, replies: number): string {
  switch (row.status) {
    case "checking":
      return "A person is checking your job before roofers see it. They may ring you. Come back to this page to see how it's going.";
    case "refused":
      return `We haven't shown this job to roofers. ${row.refused_reason ?? ""}`;
    case "chosen":
      return "You've chosen a firm. The others can see that the job has gone.";
    case "closed":
      return "This job is closed, so roofers can't reply to it.";
    case "live":
      if (over) return "The date for prices has passed.";
      return `Roofers can see your job until ${longDate(row.prices_by)}. ${replies === 0 ? "Nobody has replied yet. We don't send emails, so look here again in a few days." : "New replies appear on this page."}`;
  }
}

/** Where a customer sees who has replied. The secret in the link is the way in. */
export default async function MyJobPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  const row = await getJobByKey(key);
  if (!row) notFound();
  const [offers, head] = await Promise.all([getOffers(row.id), headers()]);

  const { job } = row;
  const over = isOver(row.prices_by);
  const hidden = isSealed(job.kind) && !over;
  const replies: Reply[] = offers.map(({ id, firm, offer, ...o }) => ({
    id,
    firm,
    shared: Boolean(o.shared_at),
    chosen: Boolean(o.chosen_at),
    wantsVisit: offer.type === "visit",
    message: offer.message,
    contact: {
      name: offer.contact,
      phone: offer.phone,
      email: offer.email,
    },
    // Left out here, not hidden on the page, so nobody can peek.
    price:
      offer.type === "visit" || hidden
        ? null
        : {
            parts: offer.parts,
            ...offerTotals(offer),
            // After the totals, whose vat is an amount.
            vat: offer.vat,
            not_included: offer.not_included,
            start: offer.start,
            guarantee: offer.guarantee,
          },
  }));
  const prices = offers.filter((o) => o.offer.type === "price").length;
  const open = row.status === "live" || row.status === "checking";

  const origin = `${head.get("x-forwarded-proto") ?? "http"}://${head.get("host")}`;
  const link = `${origin}/my-job/${key}`;
  const email = `mailto:${job.email}?subject=${encodeURIComponent(`My roofing job: ${job.title}`)}&body=${encodeURIComponent(link)}`;

  return (
    <>
      <h1 style={{ fontSize: 30, lineHeight: 1.2, marginBottom: 10 }}>
        {job.title}
      </h1>
      <p style={{ fontSize: 17, color: "var(--ink-2)", marginBottom: 24 }}>
        {where(row, over, replies.length)}
      </p>

      {open && (
        <div className="card card-pad no-print" style={{ marginBottom: 20 }}>
          <strong>
            Keep this link. It&apos;s the only way back to your job.
          </strong>
          <CopyValue label="Your private link" value={link} />
          <p style={{ fontSize: 15, margin: "10px 0 0" }}>
            <a href={email} style={{ color: "var(--accent)" }}>
              Email it to yourself
            </a>
            . Don&apos;t give it to anyone who shouldn&apos;t see your prices.
          </p>
        </div>
      )}

      {hidden && prices > 0 && (
        <p className="card card-pad" style={{ marginBottom: 20 }}>
          {prices === 1 ? "1 price is in." : `${prices} prices are in.`}{" "}
          You&apos;ll see {prices === 1 ? "it" : "them"} after{" "}
          {longDate(row.prices_by)}, so every firm is treated the same.
        </p>
      )}

      <Replies
        jobKey={key}
        replies={replies}
        cover={job.cover}
        today={ukDay()}
        live={row.status === "live"}
        canChoose={row.status === "live" && !hidden}
      />

      {job.answers[LEASEHOLDERS] === "Yes" && (
        <div className="card card-pad" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 18, marginBottom: 8 }}>
            Charging leaseholders
          </h2>
          <p style={{ margin: 0, color: "var(--ink-2)" }}>
            If any leaseholder will pay more than £250, you usually need at
            least two estimates, one from a firm with no link to you, and to
            consult them before you choose. You have {prices} so far.{" "}
            <a
              href="https://www.lease-advice.org/building-management/right-to-manage/running-a-right-to-manage-company/section-20-consultation/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "var(--accent)" }}
            >
              Read the steps
            </a>
            . Print this page to keep a record.
          </p>
        </div>
      )}

      <JobActions
        jobKey={key}
        canAddWeek={
          row.status === "live" && !(isSealed(job.kind) && over && prices > 0)
        }
        open={open}
        publicLink={
          row.status === "live" && !over
            ? `${origin}/opportunities/${row.id}`
            : null
        }
        another={`/post-a-job?again=${key}`}
      />

      <details className="card fold">
        <summary>What you posted</summary>
        <div className="fold-body">
          <p style={{ whiteSpace: "pre-wrap", marginBottom: 16 }}>{job.work}</p>
          <dl className="facts">
            {jobFacts(job).map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
          {row.files.map((f) => (
            <div key={f.id}>
              <Link
                href={`/api/my-job/${key}/files/${f.id}`}
                prefetch={false}
                target="_blank"
                style={{ color: "var(--accent)" }}
              >
                {f.name}
              </Link>
            </div>
          ))}
        </div>
      </details>
    </>
  );
}
