"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/** The buttons on a job the firm added itself. */
export function OwnJobActions({
  jobId,
  started,
  hasFiles,
  over,
}: {
  jobId: string;
  /** The firm already has questions to answer for this job. */
  started: boolean;
  /** They sent files, which usually hold questions. */
  hasFiles: boolean;
  /** Won or lost, so there is nothing left to write. */
  over: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    if (!confirm("Delete this job and any answers you've written for it?"))
      return;
    setDeleting(true);
    setFailed(false);
    const res = await fetch(`/api/own-jobs/${jobId}`, {
      method: "DELETE",
    }).catch(() => null);
    if (res?.ok) {
      router.push("/pipeline");
      router.refresh();
    } else {
      setFailed(true);
      setDeleting(false);
    }
  }

  function openQuote() {
    const quote = document.getElementById("quote") as HTMLDetailsElement | null;
    if (!quote) return;
    quote.open = true;
    quote.scrollIntoView({ behavior: "smooth" });
  }

  // Most jobs a firm adds need a price. One with questions needs answers first.
  const questionsFirst = started || hasFiles;
  const answer = (
    <Link
      href={`/opportunities/${jobId}/rfp`}
      className={questionsFirst ? "btn primary" : "btn"}
    >
      {started
        ? "Carry on with your answer"
        : hasFiles
          ? "Start your answer"
          : "Answer their questions"}
    </Link>
  );

  return (
    <div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {!over && questionsFirst && answer}
        {!over && (
          <button
            type="button"
            className={questionsFirst ? "btn" : "btn primary"}
            onClick={openQuote}
          >
            Write a quote
          </button>
        )}
        {!over && !questionsFirst && answer}
        <Link href={`/pipeline/add?job=${jobId}`} className="btn">
          Change the details
        </Link>
        <button className="btn ghost" onClick={remove} disabled={deleting}>
          {deleting ? "Deleting…" : "Delete"}
        </button>
      </div>
      {failed && (
        <p
          role="alert"
          style={{ fontSize: 15, color: "var(--danger)", marginTop: 10 }}
        >
          That didn&apos;t delete. Try again.
        </p>
      )}
    </div>
  );
}
