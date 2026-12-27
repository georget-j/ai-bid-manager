"use client";

import { useCallback, useState } from "react";
import { BackToBid } from "@/components/BackToBid";
import { CredentialsPanel } from "@/components/CredentialsPanel";
import { DocumentList } from "@/components/DocumentList";
import { DocumentUpload } from "@/components/DocumentUpload";
import { BUSINESS_TABS, PageTabs } from "@/components/PageTabs";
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
    <div style={{ maxWidth: 960 }}>
      <div className="page-head">
        <div className="title-block">
          <h1>My business</h1>
          <p className="subtitle">
            Add past jobs, policies and certificates. We write your answers from
            these. Only your firm can see them.
          </p>
        </div>
      </div>
      <BackToBid />
      <PageTabs tabs={BUSINESS_TABS} />

      {/* One uploader for both states, so its progress messages survive when the
          first document lands and the starter advice goes away. */}
      <div className="card card-pad" style={{ marginBottom: 36 }}>
        {firstRun ? (
          <>
            <div className="eyebrow" style={{ marginBottom: 8 }}>
              Start here
            </div>
            <h2 style={{ fontSize: 17, margin: "0 0 6px" }}>
              Add the documents you already have
            </h2>
            <p
              style={{
                fontSize: 15,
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
                    fontSize: 15,
                    color: "var(--ink-2)",
                    lineHeight: 1.45,
                  }}
                >
                  <span
                    aria-hidden
                    style={{
                      color: "var(--success)",
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    ✓
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            Add a document
          </div>
        )}
        <DocumentUpload onSuccess={handleNewDoc} />
        {firstRun && (
          <div style={{ marginTop: 18 }}>
            <SampleDataLoader set="roofing" onSuccess={handleNewDoc} />
          </div>
        )}
      </div>

      <div className="section-title">Your documents</div>
      <DocumentList refreshKey={refreshKey} onCountChange={handleCountChange} />

      <details className="card fold" style={{ marginTop: 36 }}>
        <summary>Keep track of when certificates run out</summary>
        <div className="fold-body">
          <CredentialsPanel />
        </div>
      </details>
    </div>
  );
}
