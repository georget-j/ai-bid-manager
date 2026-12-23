"use client";

import { useCallback, useState } from "react";
import { CredentialsPanel } from "@/components/CredentialsPanel";
import { DocumentList } from "@/components/DocumentList";
import { DocumentUpload } from "@/components/DocumentUpload";
import { SampleDataLoader } from "@/components/SampleDataLoader";

const STARTER_CHECKLIST = [
  "A short overview of your firm",
  "2 or 3 roofing jobs you're proud of, with the value and the result",
  "Insurance certificates and accreditations, such as CHAS or Constructionline",
  "Your health and safety, quality and environmental policies",
  "A past tender response, if you have one",
];

export default function DocumentsPage() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [mainCount, setMainCount] = useState<number | null>(null);

  const handleNewDoc = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const handleCountChange = useCallback(
    (collection: "main" | "procurement", count: number) => {
      if (collection === "main") setMainCount(count);
    },
    [],
  );

  const firstRun = mainCount === 0;

  return (
    <div>
      <div className="page-head">
        <div className="title-block">
          <h1>My documents</h1>
          <p className="subtitle">
            Your past jobs, policies and certificates. Your tender answers are
            drafted from these and your business details, so the more you add,
            the better they get.
          </p>
        </div>
      </div>

      {/* Privacy strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 14px",
          border: "1px solid var(--border)",
          borderRadius: "var(--r-sm)",
          background: "var(--surface-2)",
          marginBottom: 24,
          fontSize: 13,
          color: "var(--ink-2)",
        }}
      >
        <span aria-hidden style={{ fontSize: 14 }}>
          🔒
        </span>
        <span>
          Private to your organisation — only your team can see or search these
          files.
        </span>
      </div>

      {firstRun ? (
        /* Teaching first-run state: what to upload, the dropzone, and sample data */
        <div className="card card-pad" style={{ marginBottom: 36 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>
            Start here
          </div>
          <h2 style={{ fontSize: 17, margin: "0 0 6px" }}>
            Add the documents you already have
          </h2>
          <p
            style={{
              fontSize: 13.5,
              color: "var(--ink-2)",
              margin: "0 0 10px",
            }}
          >
            Most firms start with:
          </p>
          <ul
            style={{
              listStyle: "none",
              margin: "0 0 18px",
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {STARTER_CHECKLIST.map((item) => (
              <li
                key={item}
                style={{
                  display: "flex",
                  gap: 8,
                  fontSize: 13,
                  color: "var(--ink-2)",
                  lineHeight: 1.45,
                }}
              >
                <span
                  aria-hidden
                  style={{ color: "#059669", fontWeight: 700, flexShrink: 0 }}
                >
                  ✓
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <DocumentUpload onSuccess={handleNewDoc} />
          <div style={{ marginTop: 18 }}>
            <SampleDataLoader set="roofing" onSuccess={handleNewDoc} />
          </div>
        </div>
      ) : (
        <div className="card card-pad" style={{ marginBottom: 36 }}>
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            Add a document
          </div>
          <DocumentUpload onSuccess={handleNewDoc} />
        </div>
      )}

      <div className="section-title">Your documents</div>
      <DocumentList refreshKey={refreshKey} onCountChange={handleCountChange} />

      <div className="section-title" style={{ marginTop: 36 }}>
        Your credentials
      </div>
      <CredentialsPanel />
    </div>
  );
}
