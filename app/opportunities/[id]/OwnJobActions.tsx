"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/** The buttons on a job the firm added itself. */
export function OwnJobActions({
  jobId,
  started,
}: {
  jobId: string;
  /** The firm already has questions to answer for this job. */
  started: boolean;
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

  return (
    <div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Link href={`/opportunities/${jobId}/rfp`} className="btn primary">
          {started ? "Carry on with your answer" : "Start your answer"}
        </Link>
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
