"use client";

// Which of the firm's past jobs this buyer sees. The picks go in the Word file as
// pages of their own, and new drafts talk about them.

import { useState } from "react";
import Link from "next/link";
import { Tick } from "@/app/supplier-lists/ui";
import { jobLine } from "@/lib/supplier-pack/facts";
import { MAX_SHOWN_JOBS, type PastJob } from "@/lib/supplier-pack/types";

export function JobsToShow({
  opportunityId,
  jobs,
  initialShown,
}: {
  opportunityId: string;
  jobs: PastJob[];
  initialShown: string[];
}) {
  const [shown, setShown] = useState(() =>
    initialShown.filter((id) => jobs.some((job) => job.id === id)),
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function toggle(id: string, on: boolean) {
    const before = shown;
    const next = on ? [...shown, id] : shown.filter((s) => s !== id);
    setShown(next);
    setSaving(true);
    setProblem(null);
    const res = await fetch(`/api/opportunities/${opportunityId}/shown-jobs`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobs: next }),
    }).catch(() => null);
    if (!res?.ok) {
      setShown(before);
      setProblem("That didn't save. Try again.");
    }
    setSaving(false);
  }

  return (
    <details className="card fold" style={{ marginBottom: 0 }}>
      <summary>
        Past jobs to show this buyer
        {shown.length > 0 && ` (${shown.length} picked)`}
      </summary>
      <div className="fold-body">
        <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 12px" }}>
          {jobs.length === 0
            ? "You haven't added any past jobs yet. Buyers often ask for up to three like theirs."
            : `Pick up to ${MAX_SHOWN_JOBS}. Each one goes at the end of your Word file with its photos and who to ask about it, and new drafts talk about these jobs. Leave them out if the buyer doesn't allow extra pages.`}
        </p>
        <fieldset
          disabled={saving}
          style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
        >
          {jobs.map((job) => {
            const on = shown.includes(job.id!);
            const photos = job.photos?.length ?? 0;
            return (
              <Tick
                key={job.id}
                checked={on}
                disabled={!on && shown.length >= MAX_SHOWN_JOBS}
                onChange={(checked) => void toggle(job.id!, checked)}
                label={jobLine(job)}
                note={
                  photos > 0
                    ? `${photos} photo${photos === 1 ? "" : "s"}`
                    : "No photos yet"
                }
              />
            );
          })}
        </fieldset>
        {problem && (
          <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
            {problem}
          </p>
        )}
        <Link
          href="/supplier-lists?tab=paperwork#jobs"
          className="btn"
          style={{ marginTop: 12 }}
        >
          {jobs.length === 0 ? "Add your past jobs" : "Add or change jobs"}
        </Link>
      </div>
    </details>
  );
}
