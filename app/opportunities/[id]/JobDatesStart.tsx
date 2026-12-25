"use client";

// The four dates to put in once a bid is won, all on one form. After that they are
// a list like any other.

import { useState } from "react";
import { TextField } from "@/app/profile/fields";
import {
  addMonths,
  isDay,
  jobOrderProblem,
  type BidDate,
} from "@/lib/bid-dates";
import { parseValue } from "@/lib/own-jobs";

const pair = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 14,
  alignItems: "end",
  marginBottom: 14,
} as const;

export function JobDatesStart({
  url,
  suggested,
  onSaved,
}: {
  url: string;
  /** The contract dates in the buyer's notice. */
  suggested: { start: string; finish: string };
  onSaved: (dates: BidDate[]) => void;
}) {
  const [form, setForm] = useState({
    ...suggested,
    defects_end: "",
    retention: "",
    amount: "",
  });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    const amount = parseValue(form.amount);
    if (Number.isNaN(amount)) {
      setProblem("Write how much is held back as a number, such as 4,500.");
      return;
    }
    if (amount && !form.retention) {
      setProblem("Add the date the money held back is due.");
      return;
    }
    const dates = (
      ["start", "finish", "defects_end", "retention"] as const
    ).flatMap((kind) =>
      form[kind]
        ? [
            {
              kind,
              on_date: form[kind],
              ...(kind === "retention" && { amount }),
            },
          ]
        : [],
    );
    if (dates.length === 0) {
      setProblem("Add at least one date.");
      return;
    }
    const order = jobOrderProblem(dates);
    if (order) {
      setProblem(order);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dates }),
      });
      const data = (await res.json()) as { dates?: BidDate[]; error?: string };
      if (res.ok && data.dates) return onSaved(data.dates);
      setProblem(data.error ?? "That didn't save. Try again.");
    } catch {
      setProblem("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 14px" }}>
        Fill in what you know from your contract. You can add the rest later.
        {(suggested.start || suggested.finish) &&
          " The start and finish are from the buyer's notice, so check them."}
      </p>
      <div style={pair}>
        <TextField
          label="Start on site"
          type="date"
          value={form.start}
          onChange={set("start")}
        />
        <TextField
          label="Finish"
          type="date"
          value={form.finish}
          onChange={set("finish")}
        />
      </div>
      <TextField
        label="Defects period ends"
        hint="Until then you come back to fix any faults. It's often 6 or 12 months after you finish."
        type="date"
        value={form.defects_end}
        onChange={set("defects_end")}
        style={{ maxWidth: 320, marginBottom: 8 }}
      />
      {isDay(form.finish) && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 14,
          }}
        >
          {[6, 12].map((months) => (
            <button
              key={months}
              type="button"
              className="btn"
              onClick={() => set("defects_end")(addMonths(form.finish, months))}
            >
              {months} months after
            </button>
          ))}
        </div>
      )}
      <div style={pair}>
        <TextField
          label="Money held back is due"
          type="date"
          value={form.retention}
          onChange={set("retention")}
        />
        <TextField
          label="How much, in pounds"
          value={form.amount}
          onChange={set("amount")}
        />
      </div>
      <p style={{ fontSize: 14, color: "var(--muted)", margin: "0 0 14px" }}>
        If it comes back in two parts, put the first here and add the second
        after you save.
      </p>
      <button className="btn primary" disabled={busy}>
        {busy ? "Saving…" : "Save dates"}
      </button>
      {problem && (
        <p
          role="alert"
          style={{ fontSize: 14, color: "var(--danger)", margin: "8px 0 0" }}
        >
          {problem}
        </p>
      )}
    </form>
  );
}
