"use client";

import { useState } from "react";
import { PlanPrompt } from "@/components/PlanPrompt";

/** The foot of the quote and the safety plan: what's missing, then the file. */
export function PaperworkDownload({
  opportunityId,
  file,
  name,
  gaps,
  locked,
  save,
  status,
  error,
}: {
  opportunityId: string;
  file: "quote" | "safety-plan";
  /** "quote", as in "Download the quote". */
  name: string;
  gaps: string[];
  /** True until the company has a plan. */
  locked: boolean;
  save: () => Promise<boolean>;
  status: "idle" | "saving" | "saved";
  error: string | null;
}) {
  const [asked, setAsked] = useState(false);

  async function download() {
    setAsked(true);
    const saved = await save();
    if (!saved || gaps.length > 0) return;
    window.location.assign(
      `/api/opportunities/${opportunityId}/paperwork/export?file=${file}`,
    );
  }

  return (
    <div
      style={{
        borderTop: "1px solid var(--border)",
        marginTop: 20,
        paddingTop: 20,
      }}
    >
      {asked && gaps.length > 0 && (
        <div role="alert" style={{ marginBottom: 14, fontSize: 15 }}>
          <p style={{ fontWeight: 600, margin: "0 0 4px" }}>
            Before you can download it:
          </p>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {gaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </div>
      )}
      {locked && gaps.length === 0 ? (
        <PlanPrompt
          what={`download the ${name}`}
          returnTo={`/opportunities/${opportunityId}`}
        />
      ) : (
        <button type="button" className="btn primary" onClick={download}>
          Download the {name}
        </button>
      )}
      <p
        role={error ? "alert" : "status"}
        style={{
          fontSize: 15,
          color: error ? "var(--danger)" : "var(--ink-2)",
          margin: "10px 0 0",
        }}
      >
        {error ??
          (status === "saving"
            ? "Saving…"
            : status === "saved"
              ? "✓ Saved"
              : "We save it as you go. It downloads as a Word file.")}
      </p>
    </div>
  );
}
