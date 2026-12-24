"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Field, labelStyle, TextField } from "@/app/profile/fields";
import { shrinkPhoto } from "@/app/supplier-lists/shrink-photo";
import { Choices } from "@/components/Choices";
import {
  COVER,
  CUSTOMER_KINDS,
  firstProblem,
  isOrganisation,
  isSealed,
  MAX_FILES,
  MAX_PDF_BYTES,
  questionsFor,
  ROOFS,
  type PostedJobForm,
} from "@/lib/posted-jobs";

const gap = { marginBottom: 20 } as const;
const pair = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 16,
  ...gap,
} as const;

const STEPS: { title: string; fields: (keyof PostedJobForm)[] }[] = [
  { title: "Who is it for?", fields: ["kind", "organisation"] },
  { title: "What needs doing?", fields: ["title", "work", "roof", "leaking"] },
  {
    title: "What roofers need to know",
    fields: [
      "town",
      "postcode",
      "answers",
      "prices_by",
      "start",
      "budget",
      "cover",
    ],
  },
  {
    title: "How they reach you",
    fields: ["name", "phone", "email", "address"],
  },
];

const plain = (options: readonly string[]) =>
  options.map((o) => ({ value: o, label: o }));

/** Sends one file. Returns what went wrong, or null. */
async function sendFile(key: string, file: File): Promise<string | null> {
  try {
    const isPdf = file.type === "application/pdf";
    if (isPdf && file.size > MAX_PDF_BYTES) return `${file.name} is over 4 MB.`;
    const body = isPdf ? file : await shrinkPhoto(file);
    const res = await fetch(
      `/api/my-job/${key}/files?name=${encodeURIComponent(file.name)}`,
      { method: "POST", body },
    );
    if (res.ok) return null;
    const data = (await res.json()) as { error?: string };
    return `${file.name}: ${data.error ?? "it didn't save."}`;
  } catch {
    return `${file.name} couldn't be read.`;
  }
}

export function PostJobForm({ initial }: { initial: PostedJobForm }) {
  const router = useRouter();
  const top = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Set when the job saved but some files didn't. */
  const [notAdded, setNotAdded] = useState<{
    key: string;
    problems: string[];
  } | null>(null);

  const set =
    <K extends keyof PostedJobForm>(field: K) =>
    (value: PostedJobForm[K]) =>
      setForm((f) => ({ ...f, [field]: value }));

  function go(to: number) {
    setError(null);
    setStep(to);
    top.current?.scrollIntoView({ block: "start" });
  }

  async function next(e: React.FormEvent) {
    e.preventDefault();
    const problem = firstProblem(form, STEPS[step].fields);
    if (problem) return setError(problem);
    if (step < STEPS.length - 1) return go(step + 1);

    setBusy("Posting…");
    setError(null);
    let key: string;
    try {
      const res = await fetch("/api/post-a-job", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as { key?: string; error?: string };
      if (!data.key) {
        setError(data.error ?? "That didn't save. Try again.");
        setBusy(null);
        return;
      }
      key = data.key;
    } catch {
      setError("That didn't save. Check your connection and try again.");
      setBusy(null);
      return;
    }
    const problems: string[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(`Adding file ${i + 1} of ${files.length}…`);
      const problem = await sendFile(key, file);
      if (problem) problems.push(problem);
    }
    if (problems.length > 0) {
      setNotAdded({ key, problems });
      setBusy(null);
      return;
    }
    router.push(`/my-job/${key}`);
  }

  if (notAdded) {
    return (
      <div className="card card-pad" role="alert">
        <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
          Your job is posted, but not every file went in.
        </p>
        <ul className="how-to" style={gap}>
          {notAdded.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <Link href={`/my-job/${notAdded.key}`} className="btn primary">
          Go to your job
        </Link>
      </div>
    );
  }

  const { kind } = form;
  return (
    <div ref={top} style={{ scrollMarginTop: 80 }}>
      <form onSubmit={next} noValidate className="card card-pad">
        <p style={{ fontSize: 14, color: "var(--muted)", margin: "0 0 4px" }}>
          Step {step + 1} of {STEPS.length}
        </p>
        <h2 style={{ fontSize: 22, marginBottom: 20 }}>{STEPS[step].title}</h2>

        {step === 0 && (
          <>
            <Choices
              label="I'm posting for"
              name="kind"
              options={CUSTOMER_KINDS.map((k) => ({
                value: k.key,
                label: k.label,
              }))}
              value={kind}
              onChange={(value) =>
                // Answers to one kind's questions mean nothing for another.
                setForm((f) => ({ ...f, kind: value, answers: {} }))
              }
            />
            {kind && isOrganisation(kind) && (
              <TextField
                label="Name of the organisation"
                hint="Roofers see this."
                value={form.organisation}
                onChange={set("organisation")}
                style={gap}
              />
            )}
          </>
        )}

        {step === 1 && (
          <>
            <TextField
              label="Give the job a short name"
              hint="Leave out the address. Only firms you choose will see that."
              value={form.title}
              onChange={set("title")}
              placeholder="e.g. Replace flat roof on a block of 12 flats"
              style={gap}
            />
            <Field
              label="What's wrong, and what do you want done?"
              hint="Rough sizes, how old the roof is and how to get to it all help."
              style={gap}
            >
              <textarea
                className="textarea"
                rows={6}
                value={form.work}
                onChange={(e) => set("work")(e.target.value)}
              />
            </Field>
            <Choices
              label="Kind of roof"
              name="roof"
              options={plain(ROOFS)}
              value={form.roof}
              onChange={set("roof")}
            />
            <Choices
              label="Is water getting in now?"
              name="leaking"
              options={plain(["Yes", "No"])}
              value={form.leaking}
              onChange={(v) => set("leaking")(v as "Yes" | "No")}
            />
            <div style={gap}>
              <span style={labelStyle}>Photos and documents</span>
              <p
                style={{
                  fontSize: 14,
                  color: "var(--muted)",
                  margin: "0 0 8px",
                }}
              >
                Photos, or PDFs under 4 MB, such as a survey, a specification or
                drawings. Roofers can open these, so check they don&apos;t show
                anything private.
              </p>
              <label className="btn" style={{ cursor: "pointer" }}>
                <input
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  className="sr-only"
                  onChange={(e) => {
                    const chosen = [...(e.target.files ?? [])];
                    setFiles((all) => [...all, ...chosen].slice(0, MAX_FILES));
                    e.target.value = "";
                  }}
                />
                {files.length > 0 ? "Add more" : "Add photos or files"}
              </label>
              {files.map((file, i) => (
                <div
                  key={`${file.name}-${i}`}
                  style={{ display: "flex", alignItems: "center", gap: 8 }}
                >
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                    {file.name}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setFiles(files.filter((f) => f !== file))}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {step === 2 && kind && (
          <>
            <div style={pair}>
              <TextField
                label="Town and county"
                value={form.town}
                onChange={set("town")}
                placeholder="e.g. Maidstone, Kent"
              />
              <TextField
                label="Postcode of the building"
                hint="Roofers see only the first half."
                value={form.postcode}
                onChange={set("postcode")}
              />
            </div>
            {questionsFor(kind).map((q) => (
              <Choices
                key={q.key}
                label={q.label}
                hint={q.hint}
                name={q.key}
                options={plain(q.options)}
                value={form.answers[q.key] ?? ""}
                onChange={(answer) =>
                  setForm((f) => ({
                    ...f,
                    answers: { ...f.answers, [q.key]: answer },
                  }))
                }
              />
            ))}
            <TextField
              label="When do you want prices by?"
              hint={
                isSealed(kind)
                  ? "You'll see every price after this day, not before, so the process is fair."
                  : "Two or three weeks gives roofers time to come and look."
              }
              type="date"
              value={form.prices_by}
              onChange={set("prices_by")}
              style={gap}
            />
            <TextField
              label="When do you want the work done? (optional)"
              value={form.start}
              onChange={set("start")}
              placeholder="e.g. Before winter"
              style={gap}
            />
            <TextField
              label="Budget (optional)"
              hint="Roofers see this. Leave it empty if you'd rather they didn't."
              value={form.budget}
              onChange={set("budget")}
              placeholder="e.g. £8,000"
              style={gap}
            />
            <Choices
              label="How much public liability cover should they have?"
              hint="It pays for damage or injury they cause. £2 million is common on homes. Bigger buildings often ask for £5 million."
              name="cover"
              options={COVER}
              value={form.cover}
              onChange={set("cover")}
            />
          </>
        )}

        {step === 3 && (
          <>
            <p style={{ fontSize: 16, color: "var(--ink-2)", ...gap }}>
              Roofers don&apos;t see any of this until you press “Share my
              details” next to their name.
            </p>
            <TextField
              label="Your name"
              value={form.name}
              onChange={set("name")}
              style={gap}
            />
            <div style={pair}>
              <TextField
                label="Phone"
                value={form.phone}
                onChange={set("phone")}
              />
              <TextField
                label="Email"
                value={form.email}
                onChange={set("email")}
              />
            </div>
            <TextField
              label="Address of the building"
              value={form.address}
              onChange={set("address")}
              style={gap}
            />
            <details style={gap}>
              <summary style={{ cursor: "pointer", color: "var(--accent)" }}>
                What we do with your details
              </summary>
              <p style={{ fontSize: 15, color: "var(--ink-2)", marginTop: 8 }}>
                We use them to check the job is real, and we may ring you about
                it. We pass them to a roofer only when you say so. We don&apos;t
                sell them. You can delete the job and everything in it at any
                time from its page, and we delete it a year after you post it.
              </p>
            </details>
          </>
        )}

        {error && (
          <p role="alert" style={{ color: "var(--danger)", marginBottom: 12 }}>
            {error}
          </p>
        )}
        <div style={{ display: "flex", gap: 10 }}>
          <button type="submit" className="btn primary" disabled={!!busy}>
            {busy ?? (step < STEPS.length - 1 ? "Next" : "Post the job")}
          </button>
          {step > 0 && !busy && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => go(step - 1)}
            >
              Back
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
