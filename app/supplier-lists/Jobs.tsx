"use client";

import { useState } from "react";
import { TextField } from "@/app/profile/fields";
import { jobLine } from "@/lib/supplier-pack/facts";
import type { PastJob } from "@/lib/supplier-pack/types";
import { Section } from "./ui";

const EMPTY: Required<PastJob> = {
  client: "",
  work: "",
  value: "",
  finished: "",
  contact_name: "",
  contact_details: "",
};

const MAX_JOBS = 10;

export function Jobs({
  jobs,
  onSave,
}: {
  jobs: PastJob[];
  onSave: (jobs: PastJob[]) => Promise<boolean>;
}) {
  /** Which job is being typed: an index, "new", or none. */
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const set = (field: keyof PastJob) => (value: string) =>
    setForm((f) => ({ ...f, [field]: value }));

  function open(which: number | "new") {
    setForm(which === "new" ? EMPTY : { ...EMPTY, ...jobs[which] });
    setEditing(which);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const job = Object.fromEntries(
      Object.entries(form)
        .map(([k, v]) => [k, v.trim()])
        .filter(([, v]) => v),
    ) as unknown as PastJob;
    const next =
      editing === "new"
        ? [...jobs, job]
        : jobs.map((j, i) => (i === editing ? job : j));
    if (await onSave(next)) setEditing(null);
  }

  return (
    <Section
      id="jobs"
      title="Past jobs"
      hint="Pick three like the work you want. Private jobs count too. If you add someone to ask, check they’re happy with it first."
    >
      {jobs.map((job, i) =>
        editing === i ? null : (
          <div
            key={`${i}-${job.client}`}
            style={{
              display: "flex",
              gap: 12,
              alignItems: "baseline",
              padding: "10px 0",
              borderBottom: "1px solid var(--border)",
              fontSize: 14,
            }}
          >
            <span style={{ flex: 1, minWidth: 0 }}>{jobLine(job)}</span>
            <button
              type="button"
              className="btn sm"
              aria-label={`Edit ${job.work}`}
              onClick={() => open(i)}
            >
              Edit
            </button>
            <button
              type="button"
              className="btn ghost sm"
              aria-label={`Remove ${job.work}`}
              // The open form is tied to a position, so removing waits for it.
              disabled={editing !== null}
              onClick={() => void onSave(jobs.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
        ),
      )}

      {editing === null ? (
        jobs.length < MAX_JOBS && (
          <button
            type="button"
            className="btn"
            style={{ marginTop: 12 }}
            onClick={() => open("new")}
          >
            + Add a job
          </button>
        )
      ) : (
        <form onSubmit={submit} style={{ marginTop: 14 }}>
          <TextField
            label="What you did"
            value={form.work}
            onChange={set("work")}
            placeholder="e.g. Re-roofed 12 flats in single ply, with new insulation"
            required
            style={{ marginBottom: 14 }}
          />
          <TextField
            label="Who for"
            value={form.client}
            onChange={set("client")}
            placeholder="e.g. Ribble Vale Homes"
            required
            style={{ marginBottom: 14 }}
          />
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: 14,
              marginBottom: 14,
            }}
          >
            <TextField
              label="Roughly what it was worth"
              value={form.value}
              onChange={set("value")}
              placeholder="e.g. £48,000"
            />
            <TextField
              label="When it finished"
              value={form.finished}
              onChange={set("finished")}
              placeholder="e.g. March 2025"
            />
            <TextField
              label="Someone to ask about it"
              value={form.contact_name}
              onChange={set("contact_name")}
              placeholder="Name and job title"
            />
            <TextField
              label="Their email or phone"
              value={form.contact_details}
              onChange={set("contact_details")}
            />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" className="btn primary">
              Save job
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </Section>
  );
}
