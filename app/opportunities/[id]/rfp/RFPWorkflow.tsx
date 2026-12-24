"use client";

import { useState, type ComponentProps } from "react";
import type { NormalizedDocument } from "@/lib/procurement/types";
import { BidDates } from "../BidDates";
import type { PastJob } from "@/lib/supplier-pack/types";
import { JobsToShow } from "./JobsToShow";
import { MustHaves } from "./MustHaves";
import { RequirementsSection } from "./RequirementsSection";
import { QuestionsSection, ExportSection } from "./QuestionsSection";
import { RfpReevaluationSection } from "./RfpReevaluationSection";
import { daysUntil, formatDaysLeft } from "@/lib/dates";
import { documentLabel } from "@/lib/procurement/documents";
import { isRoofingTender } from "@/lib/response-preset";
import { uploadTenderFile } from "@/lib/upload-tender-file";
import { BuyerSiteHelp } from "@/components/BuyerSiteHelp";
import { FilePicker } from "@/components/FilePicker";

// ── Types ─────────────────────────────────────────────────────────────────────

interface OppData {
  id: string;
  title: string;
  buyer_name: string | null;
  buyer_region: string | null;
  description: string | null;
  source_url: string | null;
  value_amount: number | null;
  value_currency: string | null;
  deadline_at: string | null;
  contract_start_at: string | null;
  contract_end_at: string | null;
  notice_type: string | null;
  procurement_stage: string;
  status: string;
  cpv_codes: string[];
  framework_flag: boolean;
  /** The firm added this job itself. */
  own: boolean;
}

interface QuestionCounts {
  requirements: number;
  questions: number;
  guidance: number;
  total: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(iso: string | null | undefined) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// ── Section heading ───────────────────────────────────────────────────────────

function SectionHeading({
  step,
  title,
  subtitle,
}: {
  step: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginBottom: subtitle ? 4 : 0,
        }}
      >
        <span
          style={{
            width: 26,
            height: 26,
            borderRadius: "50%",
            background: "var(--accent)",
            color: "#fff",
            fontSize: 14,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {step}
        </span>
        <h2
          style={{
            fontSize: 15,
            fontWeight: 600,
            color: "var(--ink)",
            margin: 0,
          }}
        >
          {title}
        </h2>
      </div>
      {subtitle && (
        <p
          style={{
            fontSize: 14,
            color: "var(--muted)",
            margin: "4px 0 0 36px",
          }}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function RFPWorkflow({
  opp,
  initialDocs,
  initialUploads,
  pastJobs,
  initialShownJobs,
  initialCounts,
  buyerSite,
  canDownload,
}: {
  opp: OppData;
  initialDocs: NormalizedDocument[];
  /** Names of the files the firm has added. */
  initialUploads: string[];
  /** Null when the bid is for a client. */
  pastJobs: PastJob[] | null;
  initialShownJobs: string[];
  initialCounts: QuestionCounts;
  /** How to reach the buyer's documents. Null when the notice doesn't say. */
  buyerSite: ComponentProps<typeof BuyerSiteHelp> | null;
  canDownload: boolean;
}) {
  const [docs, setDocs] = useState<NormalizedDocument[]>(initialDocs);
  const [fetchingDocs, setFetchingDocs] = useState(false);
  const [fetchDocsError, setFetchDocsError] = useState<string | null>(null);

  const [counts, setCounts] = useState<QuestionCounts>(initialCounts);
  const [approvalKey, setApprovalKey] = useState(0);
  const [extractionKey, setExtractionKey] = useState(0);

  const [gettingDetails, setGettingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsResult, setDetailsResult] = useState<
    (QuestionCounts & { sources: string[]; warnings: string[] }) | null
  >(null);

  const roofing = isRoofingTender(opp);
  // Once we have the questions, step 1 shuts so the answers are first.
  const [showStep1, setShowStep1] = useState(initialCounts.total === 0);
  const [addingPreset, setAddingPreset] = useState(false);
  const [presetNote, setPresetNote] = useState<string | null>(null);

  const [uploads, setUploads] = useState(initialUploads);
  const [picked, setPicked] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);

  /** The questions are most likely in files the firm has yet to fetch. */
  const needFiles = !!buyerSite && uploads.length === 0 && counts.total === 0;
  const days = opp.deadline_at ? daysUntil(opp.deadline_at) : null;
  const accessibleDocs = docs.filter((d) => d.url);

  // ── Fetch documents (discovery) ───────────────────────────────────────────────

  async function fetchDocuments() {
    setFetchingDocs(true);
    setFetchDocsError(null);
    try {
      const res = await fetch(`/api/opportunities/${opp.id}/fetch-documents`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        documents?: NormalizedDocument[];
        error?: string;
      };
      if (res.ok && data.documents) {
        setDocs(data.documents.filter((d) => d.url));
      } else {
        setFetchDocsError(data.error ?? "Could not fetch documents");
      }
    } catch {
      setFetchDocsError("Network error");
    } finally {
      setFetchingDocs(false);
    }
  }

  // ── Get all details (unified extraction) ──────────────────────────────────────

  async function getAllDetails() {
    setGettingDetails(true);
    setDetailsError(null);
    try {
      const res = await fetch(`/api/opportunities/${opp.id}/extract-all`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        counts?: QuestionCounts;
        sources?: string[];
        warnings?: string[];
        error?: string;
      };
      if (!res.ok || !data.counts) {
        setDetailsError(
          data.error ?? "We couldn't pull out the details — please try again.",
        );
        // It can still have found dates.
        if (res.status === 400) setExtractionKey((k) => k + 1);
        return;
      }
      setCounts(data.counts);
      setDetailsResult({
        ...data.counts,
        sources: data.sources ?? [],
        warnings: data.warnings ?? [],
      });
      setApprovalKey((k) => k + 1);
      setExtractionKey((k) => k + 1);
    } catch {
      setDetailsError("Network error — please try again.");
    } finally {
      setGettingDetails(false);
    }
  }

  // ── Roofing preset ────────────────────────────────────────────────────────────

  async function addPreset() {
    setAddingPreset(true);
    setPresetNote(null);
    try {
      const res = await fetch(`/api/opportunities/${opp.id}/preset`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        added?: number;
        counts?: QuestionCounts;
        error?: string;
      };
      if (!res.ok || !data.counts) {
        setPresetNote(data.error ?? "That didn't work. Please try again.");
        return;
      }
      setCounts(data.counts);
      setDetailsResult(null);
      setDetailsError(null);
      setPresetNote(
        data.added
          ? `Added ${data.added} heading${data.added === 1 ? "" : "s"} to "Questions to answer" below.`
          : "Your response already covers every heading in the preset.",
      );
      setApprovalKey((k) => k + 1);
      setExtractionKey((k) => k + 1);
    } catch {
      setPresetNote("Network error. Please try again.");
    } finally {
      setAddingPreset(false);
    }
  }

  // ── Manual upload (portal-locked docs) → central store, then re-extract ────────

  async function addFiles() {
    setUploading(true);
    setUploadErrors([]);
    const problems: string[] = [];
    const left: File[] = [];
    for (const file of picked) {
      const problem = await uploadTenderFile(opp.id, file);
      if (problem) {
        problems.push(problem);
        left.push(file);
      } else {
        setUploads((all) => [...new Set([...all, file.name])]);
      }
    }
    setPicked(left);
    setUploadErrors(problems);
    setUploading(false);
    if (left.length < picked.length) await getAllDetails();
  }

  const upload = (
    <div style={{ marginBottom: 20 }}>
      {uploads.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>
            Files you&apos;ve added
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 15 }}>
            {uploads.map((name) => (
              <li key={name} style={{ overflowWrap: "anywhere" }}>
                {name}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!opp.own && (
        <>
          <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>
            Got the documents? Add them here
          </p>
          <p
            style={{
              fontSize: 16,
              color: "var(--ink-2)",
              marginBottom: 10,
            }}
          >
            We read them, list the buyer&apos;s questions and help you write the
            answers.
          </p>
        </>
      )}
      <FilePicker
        files={picked}
        onChange={setPicked}
        disabled={uploading}
        label={opp.own ? "Add files they sent you" : "Upload tender documents"}
      />
      {picked.length > 0 && (
        <button
          className="btn primary"
          style={{ marginTop: 10 }}
          onClick={addFiles}
          disabled={uploading || gettingDetails}
        >
          {uploading ? "Adding…" : "Add and get the questions"}
        </button>
      )}
      {uploadErrors.map((problem) => (
        <p
          key={problem}
          role="alert"
          style={{ fontSize: 14, color: "var(--danger)", marginTop: 8 }}
        >
          {problem}
        </p>
      ))}
    </div>
  );

  // ── Render ────────────────────────────────────────────────────────────────────

  // Steps are numbered by what this tender has, so there are never gaps.
  const requirementsStep = 2;
  const questionsStep = counts.requirements > 0 ? 3 : 2;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <header>
        <h1
          style={{
            fontSize: 24,
            fontFamily: "var(--font-serif)",
            lineHeight: 1.25,
            margin: "0 0 6px",
          }}
        >
          {opp.title}
        </h1>
        <p style={{ fontSize: 16, color: "var(--ink-2)", margin: 0 }}>
          {opp.buyer_name}
          {days !== null && (
            <span
              style={{
                color: days >= 0 && days <= 7 ? "var(--danger)" : undefined,
                fontWeight: days >= 0 && days <= 7 ? 600 : undefined,
              }}
            >
              {opp.buyer_name && " · "}
              {formatDaysLeft(days)} ({formatDate(opp.deadline_at)})
            </span>
          )}
        </p>
      </header>

      {/* ── Step 1: Get the questions ── */}
      <div className="card card-pad">
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 16,
          }}
        >
          <SectionHeading
            step="1"
            title="Get the buyer's questions"
            subtitle={
              showStep1
                ? opp.own
                  ? "We read what you've added and list everything they ask for."
                  : "We read the tender and its documents, and list everything the buyer asks for."
                : "Done. The questions are below."
            }
          />
          {counts.total > 0 && (
            <button
              className="btn ghost"
              aria-expanded={showStep1}
              onClick={() => setShowStep1((v) => !v)}
            >
              {showStep1 ? "Hide" : "Documents and new questions"}
            </button>
          )}
        </div>
        {showStep1 && (
          <>
            {buyerSite && (
              <BuyerSiteHelp
                {...buyerSite}
                quiet={!needFiles || picked.length > 0}
              />
            )}
            {needFiles && upload}
            <div
              style={{
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                marginBottom: 16,
              }}
            >
              <button
                className={
                  needFiles || picked.length > 0 ? "btn" : "btn primary"
                }
                onClick={getAllDetails}
                disabled={gettingDetails}
              >
                {gettingDetails
                  ? "Working…"
                  : counts.total > 0
                    ? "Check for new questions"
                    : needFiles
                      ? "Just read the notice for now"
                      : "Get the questions"}
              </button>
              {docs.length === 0 && !opp.own && (
                <button
                  className="btn ghost"
                  onClick={fetchDocuments}
                  disabled={fetchingDocs}
                >
                  {fetchingDocs ? "Finding…" : "Find documents"}
                </button>
              )}
            </div>

            {/* Working note */}
            {gettingDetails && (
              <p
                style={{
                  fontSize: 14,
                  color: "var(--muted)",
                  marginBottom: 12,
                }}
              >
                Reading the tender and its documents. This can take a minute…
              </p>
            )}

            {/* Result summary */}
            {detailsResult && !gettingDetails && (
              <div
                style={{
                  marginBottom: 12,
                  padding: "10px 14px",
                  background: "var(--success-tint)",
                  border: "1px solid #6ee7b7",
                  borderRadius: "var(--r-sm)",
                  fontSize: 15,
                  color: "var(--success)",
                }}
              >
                ✓ Found <strong>{detailsResult.requirements}</strong>{" "}
                requirement
                {detailsResult.requirements !== 1 ? "s" : ""} and{" "}
                <strong>{detailsResult.questions}</strong> question
                {detailsResult.questions !== 1 ? "s" : ""}
                {detailsResult.guidance > 0
                  ? ` (+ ${detailsResult.guidance} guidance)`
                  : ""}
                .
                {detailsResult.sources.length > 0 && (
                  <div
                    style={{
                      fontSize: 14,
                      color: "var(--success)",
                      marginTop: 4,
                    }}
                  >
                    Sources: {detailsResult.sources.join(" · ")}
                  </div>
                )}
              </div>
            )}

            {detailsResult &&
              !gettingDetails &&
              detailsResult.warnings.map((w) => (
                <p
                  key={w}
                  style={{
                    fontSize: 14,
                    color: "var(--warn)",
                    marginBottom: 12,
                  }}
                >
                  {w}
                </p>
              ))}

            {/* Current counts (when already extracted, before a fresh run) */}
            {counts.total > 0 && !detailsResult && !gettingDetails && (
              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                {counts.requirements > 0 && (
                  <span
                    style={{
                      fontSize: 14,
                      padding: "3px 10px",
                      borderRadius: 99,
                      background: "var(--accent-tint)",
                      color: "var(--accent)",
                      fontWeight: 600,
                    }}
                  >
                    {counts.requirements} requirement
                    {counts.requirements !== 1 ? "s" : ""}
                  </span>
                )}
                {counts.questions > 0 && (
                  <span
                    style={{
                      fontSize: 14,
                      padding: "3px 10px",
                      borderRadius: 99,
                      background: "var(--success-tint)",
                      color: "var(--success)",
                      fontWeight: 600,
                    }}
                  >
                    {counts.questions} question
                    {counts.questions !== 1 ? "s" : ""}
                  </span>
                )}
                {counts.guidance > 0 && (
                  <span
                    style={{
                      fontSize: 14,
                      padding: "3px 10px",
                      borderRadius: 99,
                      background: "var(--surface-2)",
                      color: "var(--muted)",
                    }}
                  >
                    {counts.guidance} guidance
                  </span>
                )}
              </div>
            )}

            {detailsError && (
              <p
                style={{
                  fontSize: 14,
                  color: "var(--danger)",
                  marginBottom: 12,
                }}
              >
                {detailsError}
              </p>
            )}
            {fetchDocsError && (
              <p
                style={{
                  fontSize: 14,
                  color: "var(--danger)",
                  marginBottom: 12,
                }}
              >
                {fetchDocsError}
              </p>
            )}

            {/* Tender documents (context) */}
            {accessibleDocs.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: "var(--muted)",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    marginBottom: 6,
                  }}
                >
                  Tender documents ({accessibleDocs.length})
                </div>
                {accessibleDocs.map((doc, i) => (
                  <div
                    key={doc.id ?? doc.url ?? i}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "7px 0",
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 15,
                        color: "var(--ink)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      {documentLabel(doc.title)}
                    </span>
                    {doc.url && (
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn ghost"
                        style={{
                          flexShrink: 0,
                        }}
                      >
                        Open ↗
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}

            {!needFiles && upload}

            {roofing && (
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 14,
                  borderTop: "1px solid var(--border)",
                }}
              >
                <p
                  style={{
                    fontSize: 15,
                    fontWeight: 600,
                    color: "var(--ink)",
                    margin: "0 0 4px",
                  }}
                >
                  {counts.questions > 0
                    ? "Usual roofing headings"
                    : "No questions from the buyer?"}
                </p>
                <p
                  style={{
                    fontSize: 14,
                    color: "var(--ink-2)",
                    lineHeight: 1.6,
                    margin: "0 0 10px",
                  }}
                >
                  {counts.questions > 0
                    ? "This tender already has questions. Answer those first, and add these headings only if the buyer lets you send extra information."
                    : "Start with the headings roofing buyers usually ask about. Check the tender first: if it does set questions, answer those instead."}
                </p>
                <button
                  className="btn"
                  onClick={addPreset}
                  disabled={addingPreset || gettingDetails}
                >
                  {addingPreset
                    ? "Adding…"
                    : counts.questions > 0
                      ? "Add the missing headings"
                      : "Use the usual roofing headings"}
                </button>
                {presetNote && (
                  <p
                    role="status"
                    style={{
                      fontSize: 14,
                      color: "var(--ink-2)",
                      margin: "8px 0 0",
                    }}
                  >
                    {presetNote}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Before writing: what could knock the bid out ── */}
      {counts.total > 0 && (
        <MustHaves key={`must-${extractionKey}`} opportunityId={opp.id} />
      )}
      {(counts.total > 0 || extractionKey > 0) && (
        <BidDates key={`dates-${extractionKey}`} opportunityId={opp.id} />
      )}

      {pastJobs && counts.total > 0 && (
        <JobsToShow
          opportunityId={opp.id}
          jobs={pastJobs}
          initialShown={initialShownJobs}
        />
      )}

      {/* ── Requirements ── */}
      {counts.requirements > 0 && (
        <div className="card card-pad">
          <SectionHeading
            step={String(requirementsStep)}
            title="Show you meet the requirements"
            subtitle="A short statement for each thing the buyer says you must have or do."
          />
          <RequirementsSection
            key={extractionKey}
            opportunityId={opp.id}
            initialTotal={counts.requirements}
            onApproval={() => setApprovalKey((k) => k + 1)}
          />
        </div>
      )}

      {/* ── Questions ── */}
      {counts.questions > 0 && (
        <div className="card card-pad">
          <SectionHeading
            step={String(questionsStep)}
            title="Answer the questions"
            subtitle="We draft each answer from your business details and documents. Read it, change it, then mark it as done."
          />
          <QuestionsSection
            key={extractionKey}
            opportunityId={opp.id}
            initialTotal={counts.questions}
            onApproval={() => setApprovalKey((k) => k + 1)}
            roofing={roofing}
          />
        </div>
      )}

      {/* ── Optional check ── */}
      {counts.requirements + counts.questions > 0 && (
        <details className="card fold" style={{ marginBottom: 0 }}>
          <summary>Get your answers scored before you send them</summary>
          <RfpReevaluationSection
            opportunityId={opp.id}
            itemCount={counts.requirements + counts.questions}
            refreshKey={approvalKey}
          />
        </details>
      )}

      {/* ── Download and send ── */}
      {counts.total > 0 && (
        <ExportSection
          opportunityId={opp.id}
          requirements={counts.requirements}
          questions={counts.questions}
          approvalKey={approvalKey}
          locked={!canDownload}
          route={buyerSite?.route ?? null}
          sourceUrl={opp.source_url}
          own={opp.own}
        />
      )}
    </div>
  );
}
