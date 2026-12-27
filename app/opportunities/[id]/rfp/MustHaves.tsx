"use client";

// Straight after the tender is read, before any writing: does the firm have what
// it must have to be considered?

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  mustHaveSummary,
  type CheckedMustHave,
  type MustHaveStatus,
} from "@/lib/must-haves";

interface Bid {
  id: string;
  status: string;
}

interface Result {
  items: CheckedMustHave[] | null;
  bid: Bid | null;
}

const LOOK: Record<MustHaveStatus, { label: string; color: string }> = {
  short: { label: "Falls short", color: "var(--danger)" },
  later: { label: "Get it before you start", color: "var(--warn)" },
  check: { label: "Do you have this?", color: "var(--warn)" },
  meets: { label: "✓ You have this", color: "var(--success)" },
};

export function MustHaves({
  opportunityId,
  requirements,
  onAnswered,
}: {
  opportunityId: string;
  /** How many the buyer sets that need a written reply. */
  requirements: number;
  /** A yes can finish a requirement further down the page. */
  onAnswered: () => void;
}) {
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const url = `/api/opportunities/${opportunityId}/must-haves`;

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<Result>) : Promise.reject()))
      .then((r) => !cancelled && setResult(r))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [url]);

  async function answer(item: CheckedMustHave, value: "yes" | "no" | null) {
    setBusy(`${item.questionId}${item.key}`);
    setProblem(null);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question_id: item.questionId,
        key: item.key,
        answer: value,
      }),
    }).catch(() => null);
    if (res?.ok) {
      setResult((await res.json()) as Result);
      onAnswered();
    } else setProblem("That didn't save. Try again.");
    setBusy(null);
  }

  async function stop(bid: Bid) {
    setBusy("stop");
    setProblem(null);
    const res = await fetch(`/api/pipeline/${bid.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "no-bid" }),
    }).catch(() => null);
    if (res?.ok) {
      setResult((r) => r && { ...r, bid: { ...bid, status: "no-bid" } });
    } else {
      setProblem("That didn't save. Try again.");
    }
    setBusy(null);
  }

  if (failed) {
    return (
      <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
        We couldn&apos;t check the must-haves. Refresh the page to try again.
      </p>
    );
  }
  if (!result?.items) return null;

  const { items, bid } = result;
  if (items.length === 0) {
    return (
      <p
        className="card card-pad"
        style={{ fontSize: 15, color: "var(--ink-2)", margin: 0 }}
      >
        We didn&apos;t find a set insurance cover, certificate or turnover to
        check against My business.
        {requirements > 0 &&
          " The buyer's other must-haves are further down this page, for you to answer."}{" "}
        If the buyer has more documents, add them and check again.
      </p>
    );
  }

  const open = items.filter((i) => i.status !== "meets");
  const met = items.filter((i) => i.status === "meets");
  const short = items.some((i) => i.status === "short");
  const stopped = bid?.status === "no-bid";

  function renderItem(item: CheckedMustHave, first: boolean) {
    const look = LOOK[item.status];
    const waiting = busy === `${item.questionId}${item.key}`;
    return (
      <li
        key={`${item.questionId}${item.key}`}
        style={{
          padding: "12px 0",
          borderTop: first ? undefined : "1px solid var(--border)",
          display: "flex",
          flexWrap: "wrap",
          gap: "8px 16px",
          alignItems: "center",
          opacity: waiting ? 0.6 : 1,
        }}
      >
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 500, color: "var(--ink)" }}>
            {item.label}
          </div>
          <div style={{ fontSize: 14, color: "var(--ink-2)", marginTop: 2 }}>
            <span style={{ color: look.color, fontWeight: 600 }}>
              {look.label}
            </span>
            {item.detail && <> · {item.detail}</>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {item.answer ? (
            <button
              type="button"
              className="btn ghost"
              disabled={waiting}
              onClick={() => answer(item, null)}
              aria-label={`Change your answer: ${item.label}`}
            >
              Change
            </button>
          ) : (
            item.status !== "meets" && (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={waiting}
                  onClick={() => answer(item, "yes")}
                  aria-label={`We have this: ${item.label}`}
                >
                  We have this
                </button>
                {item.status === "check" && (
                  <button
                    type="button"
                    className="btn"
                    disabled={waiting}
                    onClick={() => answer(item, "no")}
                    aria-label={`We don't have this: ${item.label}`}
                  >
                    We don&apos;t
                  </button>
                )}
              </>
            )
          )}
        </div>
      </li>
    );
  }

  return (
    <section
      className="card card-pad"
      aria-labelledby="must-haves"
      style={short ? { borderLeft: "4px solid var(--danger)" } : undefined}
    >
      <h2
        id="must-haves"
        style={{ fontSize: 18, fontWeight: 600, margin: "0 0 4px" }}
      >
        Before you start writing
      </h2>
      <p
        role="status"
        style={{ fontSize: 16, color: "var(--ink)", margin: "0 0 4px" }}
      >
        {mustHaveSummary(items)}
      </p>
      {open.length > 0 && (
        <p style={{ fontSize: 14, color: "var(--ink-2)", margin: 0 }}>
          The buyer can turn you down for missing any one of these. We compared
          them with{" "}
          <Link href="/profile" style={{ color: "var(--accent)" }}>
            My business
          </Link>
          , so check the tender&apos;s own words too.
        </p>
      )}
      {open.length > 0 && (
        <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
          {open.map((item, i) => renderItem(item, i === 0))}
        </ul>
      )}
      {met.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary
            style={{ cursor: "pointer", fontSize: 15, color: "var(--accent)" }}
          >
            What you already meet ({met.length})
          </summary>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {met.map((item, i) => renderItem(item, i === 0))}
          </ul>
        </details>
      )}
      {problem && (
        <p role="alert" style={{ fontSize: 14, color: "var(--danger)" }}>
          {problem}
        </p>
      )}
      {short && bid && (
        <div
          style={{
            marginTop: 12,
            paddingTop: 12,
            borderTop: "1px solid var(--border)",
            display: "flex",
            flexWrap: "wrap",
            gap: "8px 16px",
            alignItems: "center",
          }}
        >
          <p
            style={{
              flex: "1 1 260px",
              fontSize: 15,
              color: "var(--ink-2)",
              margin: 0,
            }}
          >
            {stopped
              ? "This job is under Finished on My bids. Your answers are kept."
              : "If you can't fix what falls short, save yourself the work. You can also ask the buyer if they'd accept what you have."}
          </p>
          {!stopped && (
            <button
              type="button"
              className="btn"
              disabled={busy === "stop"}
              onClick={() => stop(bid)}
            >
              Don&apos;t bid for this one
            </button>
          )}
        </div>
      )}
    </section>
  );
}
