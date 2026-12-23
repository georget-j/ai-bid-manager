"use client";

import { useState } from "react";
import Link from "next/link";

/** Tools for people who write bids for a living. Kept out of a roofer's way. */
export function BidTeamTools({
  opportunityId,
  opportunityTitle,
}: {
  opportunityId: string;
  opportunityTitle: string;
}) {
  const [generatingMatrix, setGeneratingMatrix] = useState(false);
  const [matrixId, setMatrixId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function generateMatrix() {
    setGeneratingMatrix(true);
    setError(null);
    try {
      const res = await fetch("/api/compliance-matrix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          opportunity_id: opportunityId,
          title: opportunityTitle,
          requirements: [
            {
              requirement_text:
                "Describe your organisation's relevant experience and track record delivering similar projects.",
              section_reference: "Experience",
              mandatory: true,
            },
            {
              requirement_text:
                "Provide evidence of relevant certifications, accreditations, and compliance frameworks held.",
              section_reference: "Certifications",
              mandatory: true,
            },
            {
              requirement_text:
                "Describe your approach to social value and how you will deliver measurable community benefits.",
              section_reference: "Social Value",
              mandatory: true,
            },
            {
              requirement_text:
                "Provide details of your cyber security posture, controls, and any relevant certifications.",
              section_reference: "Cyber Security",
              mandatory: false,
            },
            {
              requirement_text:
                "Describe your data protection and GDPR compliance arrangements.",
              section_reference: "Data Protection",
              mandatory: true,
            },
          ],
        }),
      });
      const data = (await res.json()) as { matrix_id?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to generate matrix");
      } else if (data.matrix_id) {
        setMatrixId(data.matrix_id);
      }
    } catch {
      setError("Network error — please try again.");
    } finally {
      setGeneratingMatrix(false);
    }
  }

  return (
    <div style={{ marginTop: 20 }}>
      <div className="eyebrow" style={{ marginBottom: 10 }}>
        For bid teams
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {matrixId ? (
          <Link href={`/compliance/${matrixId}`} className="btn">
            View compliance matrix
          </Link>
        ) : (
          <button
            className="btn"
            onClick={generateMatrix}
            disabled={generatingMatrix}
          >
            {generatingMatrix ? "Making…" : "Make a compliance matrix"}
          </button>
        )}
        <Link href={`/opportunities/${opportunityId}/gaps`} className="btn">
          Check a client&apos;s evidence
        </Link>
      </div>
      {error && (
        <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
