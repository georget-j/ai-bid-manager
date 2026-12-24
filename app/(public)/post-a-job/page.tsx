import { anotherJob, EMPTY_POSTED_JOB } from "@/lib/posted-jobs";
import { getJobByKey } from "@/lib/posted-jobs-store";
import { PRODUCT_NAME } from "@/lib/product";
import { PostJobForm } from "./PostJobForm";

export const dynamic = "force-dynamic";

export const metadata = {
  title: `Post a roofing job | ${PRODUCT_NAME}`,
  description:
    "Tell roofers about your job once and compare their prices side by side. Free for homes, landlords, blocks of flats, churches, schools and builders.",
};

/** ?again= is the secret of an earlier job, to start with the same details. */
export default async function PostJobPage({
  searchParams,
}: {
  searchParams: Promise<{ again?: string }>;
}) {
  const { again } = await searchParams;
  const last = again ? await getJobByKey(again) : null;
  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      <h1 style={{ fontSize: 34, lineHeight: 1.15, marginBottom: 12 }}>
        Post a roofing job
      </h1>
      <p style={{ fontSize: 17, color: "var(--ink-2)", marginBottom: 28 }}>
        Describe it once. Every roofer prices the same parts, so you can compare
        them side by side. It&apos;s free, and you choose who gets your details.
      </p>
      <PostJobForm initial={last ? anotherJob(last.job) : EMPTY_POSTED_JOB} />
    </div>
  );
}
