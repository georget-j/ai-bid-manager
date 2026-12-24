"use client";

// After the bid has gone: did we win, and if not, why. A won job's dates are in
// BidDates.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { labelStyle, SelectField, TextField } from "@/app/profile/fields";
import {
  EMPTY_RESULT,
  feedbackEmail,
  hasResult,
  LOST_REASONS,
  type BidResult,
  type LastTime,
} from "@/lib/bid-results";

const para = {
  fontSize: 15,
  lineHeight: 1.6,
  color: "var(--ink-2)",
  margin: "0 0 12px",
} as const;
const heading = { fontSize: 18, fontWeight: 600, margin: "0 0 4px" } as const;
const pair = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 14,
  marginBottom: 14,
} as const;

async function patch(
  opportunityId: string,
  body: object,
): Promise<string | null> {
  try {
    const res = await fetch(`/api/opportunities/${opportunityId}/result`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const data = (await res.json()) as { error?: string };
    return data.error ?? "That didn't save. Try again.";
  } catch {
    return "That didn't save. Try again.";
  }
}

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p
      role="alert"
      style={{ fontSize: 14, color: "var(--danger)", margin: "8px 0 0" }}
    >
      {text}
    </p>
  ) : null;
}

/** On a bid that has been sent. */
export function DidYouWin({
  opportunityId,
  announced,
  winners,
}: {
  opportunityId: string;
  /** The buyer has published the result. */
  announced: boolean;
  /** Who won, when the buyer's notice says. */
  winners: string[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function choose(status: "won" | "lost") {
    setBusy(true);
    const failed = await patch(opportunityId, { status });
    setProblem(failed);
    setBusy(false);
    if (!failed) router.refresh();
  }

  return (
    <section className="card card-pad" style={{ marginBottom: 16 }}>
      <h2 style={heading}>
        {announced ? "The buyer has announced the result" : "Heard back?"}
      </h2>
      <p style={para}>
        {winners.length > 0
          ? `Their notice says it went to ${winners.join(", ")}.`
          : "Tell us how it went when you know."}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => choose("won")}
        >
          We won it
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => choose("lost")}
        >
          We didn&apos;t get it
        </button>
      </div>
      <Problem text={problem} />
    </section>
  );
}

function TextArea({
  label,
  hint,
  value,
  max,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
}) {
  return (
    <label style={{ display: "block", marginBottom: 14 }}>
      <span style={labelStyle}>{label}</span>
      {hint && (
        <span style={{ display: "block", fontSize: 14, color: "var(--muted)" }}>
          {hint}
        </span>
      )}
      <textarea
        className="input"
        rows={3}
        maxLength={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: "100%", marginTop: 4 }}
      />
    </label>
  );
}

const FACTS: Array<[keyof BidResult, string]> = [
  ["winner", "Who won"],
  ["our_price", "Your price"],
  ["their_price", "Their price"],
  ["our_score", "Your score"],
  ["their_score", "Their score"],
];

/** What the firm wrote down, to read back. */
function ResultText({ result }: { result: BidResult }) {
  const reason = LOST_REASONS.find((r) => r.key === result.reason);
  const facts = FACTS.filter(([key]) => result[key]);
  return (
    <>
      {reason && (
        <p style={para}>
          <strong>Main reason:</strong> {reason.label}
        </p>
      )}
      {result.said && (
        <p style={{ ...para, whiteSpace: "pre-wrap" }}>
          <strong>What the buyer said:</strong> {result.said}
        </p>
      )}
      {result.next_time && (
        <p style={{ ...para, whiteSpace: "pre-wrap" }}>
          <strong>Next time:</strong> {result.next_time}
        </p>
      )}
      {facts.length > 0 && (
        <p style={para}>
          {facts.map(([key, label]) => `${label}: ${result[key]}`).join(" · ")}
        </p>
      )}
    </>
  );
}

/** On a bid the firm didn't win. */
export function LostBid({
  opportunityId,
  job,
  saved,
  winners,
  rights,
}: {
  opportunityId: string;
  job: { title: string; buyer: string | null; firm: string | null };
  saved: BidResult | null;
  winners: string[];
  /** What the buyer has to tell the firm, when that's known. */
  rights: string | null;
}) {
  const router = useRouter();
  const [form, setForm] = useState<BidResult>({
    ...EMPTY_RESULT,
    winner: winners.join(", ").slice(0, 200),
    ...saved,
  });
  const [editing, setEditing] = useState(!hasResult(saved));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const email = feedbackEmail(job);

  const set =
    <K extends keyof BidResult>(key: K) =>
    (value: BidResult[K]) =>
      setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    setBusy(true);
    const failed = await patch(opportunityId, { result: form });
    setProblem(failed);
    setBusy(false);
    if (failed) return;
    setEditing(!hasResult(form));
    router.refresh();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The email is on the page to select by hand.
    }
  }

  return (
    <section
      id="result"
      className="card card-pad"
      style={{ marginBottom: 16, scrollMarginTop: 72 }}
    >
      <h2 style={heading}>You didn&apos;t get this one</h2>
      {!editing ? (
        <>
          <ResultText result={form} />
          <button
            type="button"
            className="btn"
            onClick={() => setEditing(true)}
          >
            Change
          </button>
        </>
      ) : (
        <>
          <p style={para}>
            Find out why, and we&apos;ll remind you next time you bid to this
            buyer.
          </p>
          <details style={{ marginBottom: 18 }}>
            <summary
              style={{
                cursor: "pointer",
                fontSize: 16,
                fontWeight: 500,
                color: "var(--accent)",
                padding: "8px 0",
              }}
            >
              Ask the buyer: an email ready to send
            </summary>
            {rights && <p style={{ ...para, marginTop: 8 }}>{rights}</p>}
            <p
              style={{
                ...para,
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                background: "var(--bg-tint)",
                borderRadius: "var(--r-sm)",
                padding: 14,
              }}
            >
              {email}
            </p>
            <button type="button" className="btn" onClick={copy}>
              {copied ? "Copied" : "Copy the email"}
            </button>
          </details>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <SelectField
              label="Main reason"
              value={form.reason ?? ""}
              onChange={(v) =>
                set("reason")((v || null) as BidResult["reason"])
              }
              options={LOST_REASONS.map((r) => ({
                value: r.key,
                label: r.label,
              }))}
              placeholder="Pick one"
              style={{ marginBottom: 14, maxWidth: 380 }}
            />
            <TextArea
              label="What the buyer said"
              value={form.said}
              max={3000}
              onChange={set("said")}
            />
            <TextArea
              label="What you'll do differently next time"
              value={form.next_time}
              max={1000}
              onChange={set("next_time")}
            />
            <details style={{ marginBottom: 14 }}>
              <summary
                style={{ cursor: "pointer", fontSize: 15, padding: "8px 0" }}
              >
                Who won, prices and scores
              </summary>
              <div style={{ ...pair, marginTop: 8 }}>
                {FACTS.map(([key, label]) => (
                  <TextField
                    key={key}
                    label={label}
                    value={(form[key] as string) ?? ""}
                    onChange={(v) => set(key)(v)}
                  />
                ))}
              </div>
            </details>
            <button className="btn primary" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </button>
          </form>
        </>
      )}
      <Problem text={problem} />
    </section>
  );
}

/** On an open job, how the last bid to this buyer went. */
export function LastTimeWithBuyer({ last }: { last: LastTime }) {
  return (
    <section className="card card-pad" style={{ marginBottom: 16 }}>
      <h2 style={heading}>You&apos;ve bid to this buyer before</h2>
      <p style={para}>
        {last.won ? "You won " : "You didn't get "}
        <Link
          href={`/opportunities/${last.opportunity_id}`}
          style={{ color: "var(--accent)" }}
        >
          {last.title}
        </Link>
        .
      </p>
      {!last.won && last.result && <ResultText result={last.result} />}
    </section>
  );
}

/** On a won job, to keep it as proof for the next bid. */
export function AddToPastJobs({
  opportunityId,
  job,
  added,
}: {
  opportunityId: string;
  job: { work: string; client: string; value: string; finished: string };
  added: boolean;
}) {
  const [form, setForm] = useState(job);
  const [done, setDone] = useState(added);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`/api/opportunities/${opportunityId}/past-job`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as { error?: string };
      if (res.ok) setDone(true);
      else setProblem(data.error ?? "That didn't save. Try again.");
    } catch {
      setProblem("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p
        role="status"
        className="card card-pad"
        style={{ fontSize: 16, marginBottom: 16 }}
      >
        This is in your past jobs.{" "}
        <Link
          href="/supplier-lists?tab=paperwork#jobs"
          style={{ color: "var(--accent)" }}
        >
          Add photos
        </Link>
      </p>
    );
  }
  return (
    <details className="card fold">
      <summary>Finished the job? Add it to your past jobs</summary>
      <form
        className="fold-body"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p style={para}>
          You can then show it on your next bid. Check the details first.
        </p>
        <div style={pair}>
          <TextField
            label="What you did"
            required
            value={form.work}
            onChange={set("work")}
          />
          <TextField
            label="Who for"
            required
            value={form.client}
            onChange={set("client")}
          />
          <TextField
            label="Value, if you want to show it"
            value={form.value}
            onChange={set("value")}
          />
          <TextField
            label="When you finished"
            placeholder="March 2027"
            value={form.finished}
            onChange={set("finished")}
          />
        </div>
        <button className="btn primary" disabled={busy}>
          {busy ? "Saving…" : "Add to past jobs"}
        </button>
        <Problem text={problem} />
      </form>
    </details>
  );
}
