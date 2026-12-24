"use client";

// The dates to keep before the deadline, read from the tender or typed in. Once the
// bid is won, the dates on the job instead.

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ALL_DATE_KINDS,
  DATE_KINDS,
  JOB_DATE_KINDS,
  KIND_LABELS,
  dateLabel,
  datesOnceWon,
  formatAway,
  formatWhen,
  hasPassed,
  hasVisited,
  isJobDate,
  isOwed,
  sortDates,
  ukDay,
  type BidDate,
  type DateKind,
} from "@/lib/bid-dates";
import { parseValue } from "@/lib/own-jobs";
import { JobDatesStart } from "./JobDatesStart";

interface Form {
  /** Null when adding a new one. */
  id: string | null;
  kind: DateKind;
  label: string;
  on_date: string;
  /** Kept as it was unless the date changes. */
  end_date: string | null;
  at_time: string;
  /** Pounds held back, as typed. */
  amount: string;
}

const NEW: Form = {
  id: null,
  kind: "site_visit",
  label: "",
  on_date: "",
  end_date: null,
  at_time: "",
  amount: "",
};

const field = { display: "block", fontSize: 14, fontWeight: 500 } as const;

export function BidDates({
  opportunityId,
  won,
  hideEmpty = false,
}: {
  opportunityId: string;
  /** Show nothing until there is a date, because another page asks for them. */
  hideEmpty?: boolean;
  /** Set once the bid is won. */
  won?: {
    /** The contract dates in the buyer's notice, or empty. */
    suggested: { start: string; finish: string };
    /** The firm wrote answers here, so it can look back at what it promised. */
    hasAnswers: boolean;
  };
}) {
  const [dates, setDates] = useState<BidDate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const url = `/api/opportunities/${opportunityId}/dates`;

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((r) =>
        r.ok ? (r.json() as Promise<{ dates: BidDate[] }>) : Promise.reject(),
      )
      .then((r) => !cancelled && setDates(r.dates))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [url]);

  async function send(
    path: string,
    method: "POST" | "PATCH" | "DELETE",
    body?: object,
  ): Promise<BidDate | true | null> {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(url + path, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body && { body: JSON.stringify(body) }),
      });
      const data = (await res.json()) as { date?: BidDate; error?: string };
      if (res.ok) return data.date ?? true;
      setProblem(data.error ?? "That didn't save. Try again.");
    } catch {
      setProblem("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
    return null;
  }

  function put(date: BidDate) {
    setDates((all) => [...(all ?? []).filter((d) => d.id !== date.id), date]);
  }

  async function save() {
    if (!form) return;
    const { id, ...fields } = form;
    const amount = parseValue(fields.amount);
    if (Number.isNaN(amount)) {
      setProblem("Write how much as a number, such as 4,500.");
      return;
    }
    const saved = await send(id ? `/${id}` : "", id ? "PATCH" : "POST", {
      ...fields,
      label: fields.label.trim() || KIND_LABELS[fields.kind],
      at_time: fields.at_time || null,
      amount: fields.kind === "retention" ? amount : null,
    });
    if (!saved || saved === true) return;
    put(saved);
    setForm(null);
  }

  async function tick(date: BidDate) {
    const saved = await send(`/${date.id}`, "PATCH", { done: !date.done_at });
    if (saved && saved !== true) put(saved);
  }

  async function remove(id: string) {
    if (!(await send(`/${id}`, "DELETE"))) return;
    setDates((all) => (all ?? []).filter((d) => d.id !== id));
    setForm(null);
  }

  function edit(date: BidDate) {
    setProblem(null);
    setForm({
      id: date.id,
      kind: date.kind,
      label: date.kind === "other" ? date.label : "",
      on_date: date.on_date ?? "",
      end_date: date.end_date,
      at_time: date.at_time?.slice(0, 5) ?? "",
      amount: date.amount ? Number(date.amount).toLocaleString("en-GB") : "",
    });
  }

  if (failed) {
    return (
      <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
        We couldn&apos;t load the dates for this bid. Refresh the page to try
        again.
      </p>
    );
  }
  if (!dates || (hideEmpty && dates.length === 0)) return null;

  const today = ukDay();
  const inOrder = sortDates(
    won ? datesOnceWon(dates, today) : dates.filter((d) => !isJobDate(d)),
    today,
  );
  // Money that's overdue comes first.
  const sorted = [
    ...inOrder.filter((d) => isOwed(d, today)),
    ...inOrder.filter((d) => !isOwed(d, today)),
  ];
  const starting = Boolean(won) && !dates.some(isJobDate);
  const kinds = ALL_DATE_KINDS.filter(
    (k) =>
      k === "other" ||
      (won ? JOB_DATE_KINDS : DATE_KINDS).some((known) => known === k),
  );
  const toCome = sorted.some(
    (d) => d.on_date && !d.done_at && !hasPassed(d, today),
  );

  const visited = hasVisited(sorted);
  const visits = sorted.filter((d) => d.kind === "site_visit" && d.on_date);
  const visitToCome = visits.some((d) => !hasPassed(d, today));

  function renderDate(d: BidDate, first: boolean) {
    const passed = hasPassed(d, today);
    const owed = isOwed(d, today);
    const label = dateLabel(d);
    const visit = d.kind === "site_visit";
    const mustGo = d.must_attend && !(visit && visited);
    const soon =
      !d.done_at &&
      !passed &&
      d.on_date !== null &&
      Date.parse(d.on_date) - Date.parse(today) <= 7 * 86_400_000;
    return (
      <li
        key={d.id}
        style={{
          padding: "12px 0",
          borderTop: first ? undefined : "1px solid var(--border)",
          display: "flex",
          gap: 12,
          alignItems: "flex-start",
        }}
      >
        <input
          type="checkbox"
          checked={Boolean(d.done_at)}
          disabled={busy}
          onChange={() => tick(d)}
          aria-label={`Done: ${label}, ${formatWhen(d, today)}`}
          style={{ width: 22, height: 22, marginTop: 2, flexShrink: 0 }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 16,
              fontWeight: 500,
              color: d.done_at ? "var(--muted)" : "var(--ink)",
              textDecoration: d.done_at ? "line-through" : undefined,
            }}
          >
            {label}
            {mustGo && !d.done_at && (
              <span
                style={{
                  marginLeft: 8,
                  fontSize: 13,
                  fontWeight: 600,
                  color: "var(--danger)",
                  background: "var(--danger-tint)",
                  borderRadius: 999,
                  padding: "2px 8px",
                  whiteSpace: "nowrap",
                }}
              >
                {visit ? "You must go" : "Must do"}
              </span>
            )}
          </div>
          <div style={{ fontSize: 15, color: "var(--ink-2)", marginTop: 2 }}>
            {formatWhen(d, today)}
            {d.on_date && !d.done_at && (
              <span
                style={{
                  color:
                    soon || owed || (passed && mustGo)
                      ? "var(--danger)"
                      : undefined,
                  fontWeight:
                    soon || owed || (passed && mustGo) ? 600 : undefined,
                }}
              >
                {" · "}
                {passed
                  ? "passed"
                  : d.on_date < today
                    ? "on now"
                    : formatAway(d.on_date, today)}
              </span>
            )}
          </div>
          {passed && mustGo && !d.done_at && !(visit && visitToCome) && (
            <p
              style={{
                fontSize: 14,
                color: "var(--danger)",
                margin: "4px 0 0",
              }}
            >
              Tick it if you did it. If you didn&apos;t, ask the buyer before
              you write any more.
            </p>
          )}
          {owed && (
            <p
              style={{
                fontSize: 14,
                color: "var(--danger)",
                margin: "4px 0 0",
              }}
            >
              Tick it if you&apos;ve been paid. If you haven&apos;t, ask for it.
            </p>
          )}
          {!d.on_date && !d.done_at && (
            <p
              style={{ fontSize: 14, color: "var(--ink-2)", margin: "4px 0 0" }}
            >
              Arrange it with the buyer, then add your date here.
            </p>
          )}
          {d.source_text && (
            <details style={{ fontSize: 14, marginTop: 4 }}>
              <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
                What the buyer says
              </summary>
              <p
                style={{
                  color: "var(--ink-2)",
                  margin: "4px 0 0",
                  overflowWrap: "anywhere",
                }}
              >
                “{d.source_text}”
                {d.source_document && <> From: {d.source_document}</>}
              </p>
            </details>
          )}
        </div>
        <button
          type="button"
          className="btn ghost"
          onClick={() => edit(d)}
          aria-label={`Change ${label}`}
        >
          {d.on_date ? "Change" : "Add date"}
        </button>
      </li>
    );
  }

  return (
    <section className="card card-pad" aria-labelledby="bid-dates">
      <h2
        id="bid-dates"
        style={{
          scrollMarginTop: 90,
          fontSize: 18,
          fontWeight: 600,
          margin: "0 0 4px",
        }}
      >
        {won ? "Key dates on this job" : "Dates to keep"}
      </h2>
      {won?.hasAnswers && (
        <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 12px" }}>
          You won this one. Before you start,{" "}
          <Link
            href={`/opportunities/${opportunityId}/rfp`}
            style={{ color: "var(--accent)" }}
          >
            look back at what you promised
          </Link>
          .
        </p>
      )}
      {starting && (
        <JobDatesStart
          url={url}
          suggested={won!.suggested}
          onSaved={(saved) => setDates([...dates, ...saved])}
        />
      )}
      {sorted.length === 0 ? (
        !starting && (
          <p
            style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 12px" }}
          >
            None yet. Check the tender for a site visit and a last day for
            questions, and add them here.
          </p>
        )
      ) : (
        <ul style={{ listStyle: "none", margin: "0 0 8px", padding: 0 }}>
          {sorted.map((d, i) => renderDate(d, i === 0))}
        </ul>
      )}

      {visits.length > 1 && !visited && (
        <p style={{ fontSize: 14, color: "var(--ink-2)", margin: "0 0 12px" }}>
          There&apos;s more than one visit date. One is usually enough, but
          check what the buyer says.
        </p>
      )}

      {starting ? null : form ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            paddingTop: 12,
            borderTop: "1px solid var(--border)",
          }}
        >
          <label style={{ ...field, flex: "1 1 200px" }}>
            What is it?
            <select
              className="input"
              value={form.kind}
              onChange={(e) =>
                setForm({ ...form, kind: e.target.value as DateKind })
              }
              style={{ marginTop: 4 }}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          {form.kind === "other" && (
            <label style={{ ...field, flex: "1 1 200px" }}>
              What for?
              <input
                className="input"
                required
                maxLength={120}
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                style={{ marginTop: 4 }}
              />
            </label>
          )}
          <label style={{ ...field, flex: "1 1 150px" }}>
            Date
            <input
              className="input"
              type="date"
              required
              value={form.on_date}
              onChange={(e) =>
                setForm({ ...form, on_date: e.target.value, end_date: null })
              }
              style={{ marginTop: 4 }}
            />
          </label>
          <label style={{ ...field, flex: "1 1 120px" }}>
            Time, if there is one
            <input
              className="input"
              type="time"
              value={form.at_time}
              onChange={(e) => setForm({ ...form, at_time: e.target.value })}
              style={{ marginTop: 4 }}
            />
          </label>
          {form.kind === "retention" && (
            <label style={{ ...field, flex: "1 1 120px" }}>
              How much, in pounds
              <input
                className="input"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                style={{ marginTop: 4 }}
              />
            </label>
          )}
          <div
            style={{ display: "flex", flexWrap: "wrap", gap: 8, width: "100%" }}
          >
            <button className="btn primary" disabled={busy}>
              {busy ? "Saving…" : "Save date"}
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => setForm(null)}
            >
              Cancel
            </button>
            {form.id && (
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => remove(form.id!)}
              >
                Take it off
              </button>
            )}
          </div>
        </form>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setProblem(null);
              setForm(won ? { ...NEW, kind: "retention" } : NEW);
            }}
          >
            Add a date
          </button>
          {toCome && (
            <a
              className="btn ghost"
              href={`/api/opportunities/${opportunityId}/calendar`}
              download
            >
              Put these in my calendar
            </a>
          )}
        </div>
      )}
      {problem && (
        <p
          role="alert"
          style={{ fontSize: 14, color: "var(--danger)", margin: "8px 0 0" }}
        >
          {problem}
        </p>
      )}
    </section>
  );
}
