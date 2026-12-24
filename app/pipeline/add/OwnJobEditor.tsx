"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Field, TextField, labelStyle } from "@/app/profile/fields";
import { FilePicker } from "@/components/FilePicker";
import { OWN_JOB_KINDS, type OwnJobForm } from "@/lib/own-jobs";
import { uploadTenderFile } from "@/lib/upload-tender-file";

const gap = { marginBottom: 20 } as const;
const pair = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 16,
  ...gap,
} as const;

export function OwnJobEditor({
  jobId,
  initial,
  frameworks,
}: {
  /** The job being changed, or null for a new one. */
  jobId: string | null;
  initial: OwnJobForm;
  /** The frameworks the firm listed on My business. */
  frameworks: string[];
}) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Set when the job saved but some files didn't. */
  const [notAdded, setNotAdded] = useState<{
    id: string;
    problems: string[];
  } | null>(null);

  const set = (field: keyof OwnJobForm) => (value: string) =>
    setForm((f) => ({ ...f, [field]: value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy("Saving…");
    setError(null);
    let id: string;
    try {
      const res = await fetch(
        jobId ? `/api/own-jobs/${jobId}` : "/api/own-jobs",
        {
          method: jobId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        },
      );
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) {
        setError(data.error ?? "That didn't save. Try again.");
        setBusy(null);
        return;
      }
      id = data.id;
    } catch {
      setError("That didn't save. Check your connection and try again.");
      setBusy(null);
      return;
    }

    const problems: string[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(`Adding file ${i + 1} of ${files.length}…`);
      const problem = await uploadTenderFile(id, file);
      if (problem) problems.push(problem);
    }
    if (problems.length > 0) {
      setNotAdded({ id, problems });
      setBusy(null);
      return;
    }
    // With files in, the next thing is getting the questions out of them.
    router.push(`/opportunities/${id}${files.length > 0 ? "/rfp" : ""}`);
    router.refresh();
  }

  if (notAdded) {
    return (
      <div className="card card-pad" role="alert">
        <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
          Your job is saved, but not every file went in.
        </p>
        <ul style={{ margin: "0 0 16px", paddingLeft: 18, fontSize: 15 }}>
          {notAdded.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <Link
          href={`/opportunities/${notAdded.id}/rfp`}
          className="btn primary"
        >
          Go to the job
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="card card-pad">
      <TextField
        label="What's the job?"
        value={form.title}
        onChange={set("title")}
        placeholder="e.g. Re-roof the main hall, St Mary's School"
        required
        style={gap}
      />

      <div role="radiogroup" aria-label="Who asked you?" style={gap}>
        <span style={{ ...labelStyle, marginBottom: 6 }}>Who asked you?</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {OWN_JOB_KINDS.map(({ key, label }) => {
            const on = form.kind === key;
            return (
              <label key={key} className={on ? "choice on" : "choice"}>
                <input
                  type="radio"
                  name="kind"
                  value={key}
                  checked={on}
                  onChange={() => set("kind")(key)}
                />
                {label}
              </label>
            );
          })}
        </div>
      </div>

      {form.kind === "framework" && (
        <Field label="Which framework?" style={gap}>
          <input
            className="input"
            list="held-frameworks"
            value={form.framework}
            onChange={(e) => set("framework")(e.target.value)}
          />
          <datalist id="held-frameworks">
            {frameworks.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
      )}

      <div style={pair}>
        <TextField
          label="Who is it for?"
          value={form.buyer}
          onChange={set("buyer")}
          placeholder="The client or firm"
        />
        <TextField
          label="Rough value"
          value={form.value}
          onChange={set("value")}
          placeholder="e.g. £30,000"
        />
      </div>

      <div style={pair}>
        <TextField
          label="Deadline"
          type="date"
          value={form.deadlineDate}
          onChange={set("deadlineDate")}
        />
        <TextField
          label="Time, if they gave one"
          type="time"
          value={form.deadlineTime}
          onChange={set("deadlineTime")}
        />
      </div>

      <Field
        label="What do they want?"
        hint="Paste their email or write a few lines. We use it when drafting your answers."
        style={gap}
      >
        <textarea
          className="textarea"
          rows={5}
          value={form.description}
          onChange={(e) => set("description")(e.target.value)}
        />
      </Field>

      {!jobId && (
        <div style={gap}>
          <span style={labelStyle}>Files they sent you</span>
          <FilePicker files={files} onChange={setFiles} disabled={!!busy} />
        </div>
      )}

      <details
        style={gap}
        open={Boolean(initial.place || initial.contact) || undefined}
      >
        <summary
          style={{ cursor: "pointer", color: "var(--accent)", fontSize: 16 }}
        >
          Add where it is and who to contact
        </summary>
        <div style={{ ...pair, marginTop: 16, marginBottom: 0 }}>
          <TextField
            label="Where is it?"
            value={form.place}
            onChange={set("place")}
            placeholder="Town or postcode"
          />
          <TextField
            label="Contact"
            value={form.contact}
            onChange={set("contact")}
            placeholder="Name, phone or email"
          />
        </div>
      </details>

      {error && (
        <p
          role="alert"
          style={{ fontSize: 15, color: "var(--danger)", marginBottom: 12 }}
        >
          {error}
        </p>
      )}
      <button type="submit" className="btn primary" disabled={!!busy}>
        {busy ?? (jobId ? "Save changes" : "Add the job")}
      </button>
    </form>
  );
}
