"use client";

import Link from "next/link";
import { CopyValue } from "@/components/CopyValue";
import { useChange } from "./use-change";

export function JobActions({
  jobKey,
  canAddWeek,
  open,
  publicLink,
  another,
}: {
  jobKey: string;
  /** Not once a school or public body has seen the prices. */
  canAddWeek: boolean;
  /** Not chosen, closed or refused. */
  open: boolean;
  /** What roofers see, while they can still reply. */
  publicLink: string | null;
  another: string;
}) {
  const { busy, error, change, remove } = useChange(jobKey);
  return (
    <div className="card card-pad no-print" style={{ marginBottom: 20 }}>
      {publicLink && (
        <div style={{ marginBottom: 16 }}>
          <strong>Already know a roofer?</strong> Send them this so their price
          comes in next to the others.
          <CopyValue label="Link for roofers" value={publicLink} />
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {canAddWeek && (
          <button
            className="btn"
            disabled={busy}
            onClick={() => change({ action: "add-a-week" })}
          >
            Give roofers another week
          </button>
        )}
        <button className="btn" onClick={() => window.print()}>
          Print or save as PDF
        </button>
        <Link href={another} className="btn">
          Post another job
        </Link>
        {open && (
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              if (confirm("Close this job without choosing a firm?"))
                void change({ action: "close" });
            }}
          >
            Close the job
          </button>
        )}
        <button
          className="btn danger"
          disabled={busy}
          onClick={() => {
            if (
              confirm(
                "Delete this job, your details, the files and every reply? You can't undo this.",
              )
            )
              void remove();
          }}
        >
          Delete everything
        </button>
      </div>
      {error && (
        <p role="alert" style={{ color: "var(--danger)", marginBottom: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}
