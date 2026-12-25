"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { BID_STAGES, bidStage } from "@/lib/bid-stages";
import { byDeadline, formatDaysLeft, jobDaysLeft } from "@/lib/dates";
import {
  formatNext,
  formatNextJobDate,
  nextMoment,
  type NextDate,
} from "@/lib/bid-dates";
import { hasResult, resultsLine, type BidResult } from "@/lib/bid-results";
import { ownJobLabel, type OwnJobDetails } from "@/lib/own-jobs";
import type { BidPipelineStatus } from "@/lib/procurement/types";

interface Bid {
  id: string;
  opportunity_id: string;
  status: BidPipelineStatus;
  client_id: string | null;
  opportunity: {
    title: string;
    buyer_name: string | null;
    deadline_at: string | null;
    /** Set when the firm added the job itself. */
    own_job: OwnJobDetails | null;
    /** The buyer has named the winner. */
    awarded: boolean;
    /** A customer posted it here, so it's priced on the job's own page. */
    posted: boolean;
  } | null;
  /** What the firm wrote down about a bid it lost. */
  result: BidResult | null;
  /** The customer who posted it has given the firm their name and number. */
  has_customer_details: boolean;
  /** The firm has put in dates for a job it won. */
  has_job_dates: boolean;
  question_count: number;
  answered_count: number;
  first_matrix_id: string | null;
  /** A site visit or the like before the deadline, or what's next on a won job. */
  next_date: NextDate | null;
  /** Must-haves the firm falls short on. */
  short_count: number;
  /** "You have 3 answers to write", for firms with several people. */
  my_tasks: string | null;
}

/** Answers started from a buyer's form instead of a tender on the site. */
interface Draft {
  id: string;
  rfp_title: string;
  opportunity_id: string | null;
  grant_id: string | null;
  question_count: number;
  answered_count: number;
}

interface Client {
  id: string;
  name: string;
}

const row = {
  padding: "16px 20px",
  display: "flex",
  gap: 16,
  alignItems: "center",
  flexWrap: "wrap",
} as const;

const title = {
  fontWeight: 500,
  fontSize: 16,
  color: "var(--ink)",
  textDecoration: "none",
} as const;

const meta = { fontSize: 14, color: "var(--muted)", marginTop: 4 } as const;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  return (await res.json()) as T;
}

export default function MyBidsPage() {
  const [bids, setBids] = useState<Bid[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientId, setClientId] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  /** Marked as lost just now, so they stay in view with what to do next. */
  const [justLost, setJustLost] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      getJson<{ items: Bid[] }>("/api/pipeline"),
      getJson<{ drafts: Draft[] }>("/api/rfp/drafts"),
    ])
      .then(([pipeline, saved]) => {
        setBids(pipeline.items);
        setDrafts(saved.drafts);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
    getJson<Client[]>("/api/clients?status=active")
      .then(setClients)
      .catch(() => {});
  }, []);

  async function setStage(id: string, status: BidPipelineStatus) {
    setBusyId(id);
    setRowError(null);
    const res = await fetch(`/api/pipeline/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    if (res?.ok) {
      setBids((all) => all.map((b) => (b.id === id ? { ...b, status } : b)));
      setJustLost((ids) =>
        status === "lost" ? [...ids, id] : ids.filter((x) => x !== id),
      );
      // Which date comes next depends on whether the bid is won.
      await getJson<{ items: Bid[] }>("/api/pipeline")
        .then(({ items }) => setBids(items))
        .catch(() => {});
    } else {
      setRowError(id);
    }
    setBusyId(null);
  }

  async function remove({ id, opportunity_id, opportunity }: Bid) {
    // My bids is the only way to a job the firm added, so taking it off deletes it.
    const own = Boolean(opportunity?.own_job);
    if (
      !confirm(
        own
          ? "Delete this job and any answers you've written for it?"
          : "Take this tender off My bids? Your answers and notes are kept, and come back if you add it again.",
      )
    )
      return;
    setBusyId(id);
    setRowError(null);
    const res = await fetch(
      own ? `/api/own-jobs/${opportunity_id}` : `/api/pipeline/${id}`,
      { method: "DELETE" },
    ).catch(() => null);
    if (res?.ok) setBids((all) => all.filter((b) => b.id !== id));
    else setRowError(id);
    setBusyId(null);
  }

  const shown = bids.filter((b) => !clientId || b.client_id === clientId);
  const current = shown
    .filter((b) => !bidStage(b.status).done || justLost.includes(b.id))
    .sort((a, b) =>
      byDeadline(
        nextMoment(a.opportunity?.deadline_at, a.next_date),
        nextMoment(b.opportunity?.deadline_at, b.next_date),
      ),
    );
  // A won job stays in view until its last date has gone.
  const won = shown
    .filter((b) => b.status === "won" && (b.next_date || !b.has_job_dates))
    .sort(
      (a, b) =>
        (a.next_date?.days ?? Infinity) - (b.next_date?.days ?? Infinity) || 0,
    );
  const finished = shown.filter(
    (b) =>
      bidStage(b.status).done && !won.includes(b) && !justLost.includes(b.id),
  );
  const results = resultsLine(shown);
  const onBoard = new Set(bids.map((b) => b.opportunity_id));
  const forms = drafts.filter(
    (d) => !d.grant_id && !(d.opportunity_id && onBoard.has(d.opportunity_id)),
  );
  const empty = bids.length === 0 && forms.length === 0;

  function renderBid(bid: Bid, first: boolean) {
    const stage = bidStage(bid.status);
    const started = bid.question_count > 0;
    // A job the firm added, with no questions, may only need a quote. That's on
    // the job's own page, and writing one moves it to this stage.
    const posted = Boolean(bid.opportunity?.posted);
    const pricing = posted || (Boolean(bid.opportunity?.own_job) && !started);
    const begun = started || (pricing && stage.key === "in-progress");
    const deadline = bid.opportunity?.deadline_at;
    const days = deadline ? jobDaysLeft(deadline) : null;
    const client = clients.find((c) => c.id === bid.client_id);
    const details = [
      client?.name,
      bid.opportunity?.buyer_name,
      bid.opportunity?.own_job && ownJobLabel(bid.opportunity.own_job),
      started && `${bid.answered_count} of ${bid.question_count} done`,
    ].filter(Boolean);
    const removeLabel = bid.opportunity?.own_job
      ? "Delete this job"
      : "Take off My bids";
    return (
      <div
        key={bid.id}
        style={{
          ...row,
          borderTop: first ? undefined : "1px solid var(--border)",
          opacity: busyId === bid.id ? 0.6 : 1,
        }}
      >
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <Link href={`/opportunities/${bid.opportunity_id}`} style={title}>
            {bid.opportunity?.title ?? "Tender no longer listed"}
          </Link>
          <div style={meta}>
            {details.join(" · ")}
            {!stage.done && days !== null && (
              <span
                style={{
                  color: days >= 0 && days <= 7 ? "var(--danger)" : undefined,
                  fontWeight: days >= 0 && days <= 7 ? 600 : undefined,
                }}
              >
                {details.length > 0 && " · "}
                {days < 0 ? "Deadline passed" : formatDaysLeft(days)}
              </span>
            )}
            {bid.first_matrix_id && (
              <>
                {" · "}
                <Link
                  href={`/compliance/${bid.first_matrix_id}`}
                  style={{ color: "var(--accent)" }}
                >
                  Compliance matrix
                </Link>
              </>
            )}
          </div>
          {bid.has_customer_details && stage.key !== "lost" && (
            <Link
              href={`/opportunities/${bid.opportunity_id}`}
              style={{ ...meta, color: "var(--accent)", fontWeight: 600 }}
            >
              {stage.key === "won"
                ? "They chose you. See how to reach them"
                : "They've shared their details with you"}
            </Link>
          )}
          {stage.key === "submitted" && bid.opportunity?.awarded && !posted && (
            <div style={{ ...meta, color: "var(--ink)", fontWeight: 600 }}>
              The buyer has announced the result.{" "}
              <Link
                href={`/opportunities/${bid.opportunity_id}`}
                style={{ color: "var(--accent)" }}
              >
                Did you win?
              </Link>
            </div>
          )}
          {stage.key === "won" && bid.next_date && (
            <div
              style={{
                ...meta,
                color:
                  (bid.next_date.days ?? 0) <= 7
                    ? "var(--danger)"
                    : "var(--ink-2)",
                fontWeight: 600,
              }}
            >
              {formatNextJobDate(bid.next_date)}
            </div>
          )}
          {stage.key === "won" && !bid.has_job_dates && (
            <Link
              href={`/opportunities/${bid.opportunity_id}#bid-dates`}
              className="btn"
              style={{ marginTop: 8 }}
            >
              Add the key dates
            </Link>
          )}
          {stage.key === "lost" && !posted && !hasResult(bid.result) && (
            <Link
              href={`/opportunities/${bid.opportunity_id}#result`}
              className="btn"
              style={{ marginTop: 8 }}
            >
              Find out why
            </Link>
          )}
          {!stage.done && stage.key !== "submitted" && bid.my_tasks && (
            <div style={{ ...meta, color: "var(--ink)", fontWeight: 600 }}>
              {bid.my_tasks}
            </div>
          )}
          {!stage.done && stage.key !== "submitted" && bid.next_date && (
            <div
              style={{
                ...meta,
                color:
                  bid.next_date.days === null || bid.next_date.days <= 7
                    ? "var(--danger)"
                    : "var(--ink-2)",
                fontWeight: 600,
              }}
            >
              {formatNext(bid.next_date)}
            </div>
          )}
          {!stage.done && stage.key !== "submitted" && bid.short_count > 0 && (
            <div style={{ ...meta, color: "var(--danger)" }}>
              {bid.short_count === 1
                ? "1 must-have falls short"
                : `${bid.short_count} must-haves fall short`}
            </div>
          )}
          {rowError === bid.id && (
            <p role="alert" style={{ ...meta, color: "var(--danger)" }}>
              That didn&apos;t save. Try again.
            </p>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {(stage.key === "new-match" || stage.key === "in-progress") && (
            <Link
              href={
                pricing
                  ? `/opportunities/${bid.opportunity_id}`
                  : `/opportunities/${bid.opportunity_id}/rfp`
              }
              className={begun ? "btn primary" : "btn"}
            >
              {begun ? "Carry on" : "Start"}
            </Link>
          )}
          <select
            className="input"
            aria-label="Stage"
            value={stage.key}
            onChange={(e) =>
              setStage(bid.id, e.target.value as BidPipelineStatus)
            }
            disabled={busyId === bid.id}
            style={{ width: 130 }}
          >
            {BID_STAGES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => remove(bid)}
            disabled={busyId === bid.id}
            className="icon-btn"
            aria-label={removeLabel}
            title={removeLabel}
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 960 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>My bids</h1>
        <p className="subtitle">
          The jobs you&apos;ve saved, are writing for, or have sent.
        </p>
        {!empty && (
          <Link href="/pipeline/add" className="btn">
            Add a job you&apos;ve been invited to
          </Link>
        )}
        {clients.length > 0 && (
          <select
            className="input"
            aria-label="Client"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            style={{ width: 200 }}
          >
            <option value="">All clients</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading && (
        <p style={{ color: "var(--muted)", fontSize: 16 }}>
          Loading your bids…
        </p>
      )}

      {failed && (
        <p role="alert" style={{ fontSize: 16, color: "var(--danger)" }}>
          We couldn&apos;t load your bids. Refresh the page to try again.
        </p>
      )}

      {!loading && !failed && empty && (
        <div
          className="card card-pad"
          style={{ textAlign: "center", padding: "48px 32px" }}
        >
          <p style={{ fontSize: 15, color: "var(--ink-2)", marginBottom: 20 }}>
            Nothing here yet. Find a job you like and save it or start your
            answer. Been invited to price a job? Add it yourself.
          </p>
          <div
            style={{
              display: "flex",
              gap: 10,
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <Link href="/opportunities" className="btn primary">
              Find work
            </Link>
            <Link href="/pipeline/add" className="btn">
              Add a job
            </Link>
          </div>
        </div>
      )}

      {current.length > 0 && (
        <div className="card" style={{ marginBottom: 24 }}>
          {current.map((bid, i) => renderBid(bid, i === 0))}
        </div>
      )}

      {won.length > 0 && (
        <section style={{ marginBottom: 24 }}>
          <h2 className="section-title">Jobs you&apos;ve won</h2>
          <div className="card">
            {won.map((bid, i) => renderBid(bid, i === 0))}
          </div>
        </section>
      )}

      {forms.length > 0 && !clientId && (
        <section style={{ marginBottom: 24 }}>
          <h2 className="section-title">Other forms</h2>
          <div className="card">
            {forms.map((draft, i) => (
              <div
                key={draft.id}
                style={{
                  ...row,
                  borderTop: i > 0 ? "1px solid var(--border)" : undefined,
                }}
              >
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <Link href={`/rfp/drafts/${draft.id}`} style={title}>
                    {draft.rfp_title}
                  </Link>
                  <div style={meta}>
                    {draft.answered_count} of {draft.question_count} answered
                  </div>
                </div>
                <Link href={`/rfp/drafts/${draft.id}`} className="btn">
                  Carry on
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {finished.length > 0 && (
        <details className="card fold">
          <summary>Finished ({finished.length})</summary>
          {results && (
            <p
              style={{
                fontSize: 15,
                color: "var(--ink-2)",
                margin: 0,
                padding: "0 20px 14px",
              }}
            >
              {results}
            </p>
          )}
          {finished.map((bid) => renderBid(bid, false))}
        </details>
      )}
    </div>
  );
}
