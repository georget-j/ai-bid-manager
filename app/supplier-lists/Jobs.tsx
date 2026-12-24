"use client";

import { useRef, useState } from "react";
import { Field, SelectField, TextField } from "@/app/profile/fields";
import { jobLine } from "@/lib/supplier-pack/facts";
import {
  LISTINGS,
  MAX_JOB_PHOTOS,
  MAX_JOBS,
  PHOTO_STAGES,
  type JobPhoto,
  type PastJob,
  type PhotoStage,
} from "@/lib/supplier-pack/types";
import { shrinkPhoto } from "./shrink-photo";
import { Section } from "./ui";

const EMPTY = {
  client: "",
  work: "",
  value: "",
  finished: "",
  building: "",
  roof: "",
  listing: "",
  architect: "",
  problem: "",
  quote: "",
  quote_by: "",
  contact_name: "",
  contact_details: "",
};
type Form = typeof EMPTY;

/** The fields inside "More about it". */
const MORE: (keyof Form)[] = [
  "building",
  "roof",
  "listing",
  "architect",
  "problem",
  "quote",
  "quote_by",
];

/** A photo on the form. One just picked has a file and is sent on save. */
interface FormPhoto {
  key: string;
  stage: PhotoStage;
  src: string;
  file?: Blob;
  saved?: JobPhoto;
}

const photoUrl = (id: string) => `/api/supplier-pack/photos/${id}`;

const thumb: React.CSSProperties = {
  width: 104,
  height: 78,
  objectFit: "cover",
  borderRadius: "var(--r-sm)",
  border: "1px solid var(--border)",
  display: "block",
};

const twoCol: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 14,
  marginBottom: 14,
};

export function Jobs({
  jobs,
  onSave,
}: {
  jobs: PastJob[];
  onSave: (jobs: PastJob[]) => Promise<boolean>;
}) {
  /** Which job is being typed: an index, "new", or none. */
  const [editing, setEditing] = useState<number | "new" | null>(null);

  function remove(index: number) {
    const job = jobs[index];
    if (
      job.photos?.length &&
      !confirm("Remove this job and its photos? They can't be brought back.")
    ) {
      return;
    }
    void onSave(jobs.filter((_, i) => i !== index));
  }

  async function save(job: PastJob) {
    const next =
      editing === "new"
        ? [...jobs, job]
        : jobs.map((j, i) => (i === editing ? job : j));
    const saved = await onSave(next);
    if (saved) setEditing(null);
    return saved;
  }

  return (
    <Section
      id="jobs"
      title="Past jobs"
      hint="Add your best ones, with photos. On each bid you pick which to show. Private jobs count too. If you add someone to ask, check they’re happy with it first."
    >
      {jobs.map((job, i) =>
        editing === i ? null : (
          <div
            key={job.id ?? i}
            style={{
              padding: "12px 0",
              borderBottom: "1px solid var(--border)",
              fontSize: 15,
            }}
          >
            <div>{jobLine(job)}</div>
            {job.photos && job.photos.length > 0 && (
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                  marginTop: 10,
                }}
              >
                {job.photos.map((photo) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={photo.id}
                    src={photoUrl(photo.id)}
                    alt={photo.stage}
                    loading="lazy"
                    style={thumb}
                  />
                ))}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="btn sm"
                aria-label={`${job.photos?.length ? "Edit" : "Add photos to"} ${job.work}`}
                // One form at a time, so nothing half typed is lost.
                disabled={editing !== null}
                onClick={() => setEditing(i)}
              >
                {job.photos?.length ? "Edit" : "Edit or add photos"}
              </button>
              <button
                type="button"
                className="btn ghost sm"
                aria-label={`Remove ${job.work}`}
                disabled={editing !== null}
                onClick={() => remove(i)}
              >
                Remove
              </button>
            </div>
          </div>
        ),
      )}

      {editing !== null ? (
        <JobForm
          key={editing}
          job={editing === "new" ? null : jobs[editing]}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      ) : jobs.length < MAX_JOBS ? (
        <button
          type="button"
          className="btn"
          style={{ marginTop: 12 }}
          onClick={() => setEditing("new")}
        >
          + Add a job
        </button>
      ) : (
        <p style={{ fontSize: 14, color: "var(--muted)", marginTop: 12 }}>
          That’s {MAX_JOBS} jobs, the most we keep. Remove one to add another.
        </p>
      )}
    </Section>
  );
}

function JobForm({
  job,
  onSave,
  onCancel,
}: {
  job: PastJob | null;
  onSave: (job: PastJob) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<Form>(() => {
    const filled = { ...EMPTY };
    for (const key of Object.keys(EMPTY) as (keyof Form)[]) {
      filled[key] = job?.[key] ?? "";
    }
    return filled;
  });
  const [photos, setPhotos] = useState<FormPhoto[]>(() =>
    (job?.photos ?? []).map((saved) => ({
      key: saved.id,
      stage: saved.stage,
      src: photoUrl(saved.id),
      saved,
    })),
  );
  const [busy, setBusy] = useState<"photos" | "saving" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Decided once, so clearing a field doesn't close it.
  const [more] = useState(() => MORE.some((key) => form[key]));

  const set = (field: keyof Form) => (value: string) =>
    setForm((f) => ({ ...f, [field]: value }));

  async function addPhotos(files: File[]) {
    setProblem(null);
    setBusy("photos");
    const room = MAX_JOB_PHOTOS - photos.length;
    const added: FormPhoto[] = [];
    let unread = 0;
    for (const file of files.slice(0, room)) {
      try {
        const small = await shrinkPhoto(file);
        added.push({
          key: crypto.randomUUID(),
          // A guess in the order people pick them. Each has a menu to change it.
          stage:
            PHOTO_STAGES[
              Math.min(photos.length + added.length, PHOTO_STAGES.length - 1)
            ],
          src: URL.createObjectURL(small),
          file: small,
        });
      } catch {
        unread++;
      }
    }
    setPhotos((p) => [...p, ...added]);
    setProblem(
      [
        unread > 0 &&
          `We couldn’t read ${unread === 1 ? "one photo" : `${unread} photos`}. Try a JPG or PNG.`,
        files.length > room &&
          `Each job holds ${MAX_JOB_PHOTOS} photos, so we left out the rest.`,
      ]
        .filter(Boolean)
        .join(" ") || null,
    );
    setBusy(null);
  }

  /** Sends one new photo, and remembers it in case a later step fails. */
  async function send(photo: FormPhoto): Promise<JobPhoto> {
    if (photo.saved) return { ...photo.saved, stage: photo.stage };
    const res = await fetch("/api/supplier-pack/photos", {
      method: "POST",
      headers: { "Content-Type": "image/jpeg" },
      body: photo.file,
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
    } & Omit<JobPhoto, "stage">;
    if (!res.ok) throw new Error(body.error);
    const saved = { ...body, stage: photo.stage };
    setPhotos((all) =>
      all.map((p) => (p.key === photo.key ? { ...p, saved } : p)),
    );
    return saved;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setProblem(null);
    setBusy("saving");
    try {
      const saved: JobPhoto[] = [];
      for (const photo of photos) saved.push(await send(photo));
      const order = (photo: JobPhoto) => PHOTO_STAGES.indexOf(photo.stage);
      saved.sort((a, b) => order(a) - order(b));
      const typed = Object.fromEntries(
        Object.entries(form)
          .map(([key, value]) => [key, value.trim()])
          .filter(([, value]) => value),
      ) as unknown as PastJob;
      await onSave({
        ...typed,
        id: job?.id ?? crypto.randomUUID(),
        ...(saved.length > 0 ? { photos: saved } : {}),
      });
    } catch (error) {
      setProblem(
        (error instanceof Error &&
          !(error instanceof TypeError) &&
          error.message) ||
          "A photo didn’t save. Check your connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={submit} style={{ marginTop: 14 }}>
      <TextField
        label="What you did"
        value={form.work}
        onChange={set("work")}
        placeholder="e.g. Re-roofed 12 flats in single ply"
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
      <div style={twoCol}>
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

      <div role="group" aria-label="Photos" style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 4 }}>
          Photos
        </div>
        <p style={{ fontSize: 14, color: "var(--muted)", margin: "0 0 8px" }}>
          Up to {MAX_JOB_PHOTOS}. Before, during and after works best. Leave out
          faces and number plates.
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {photos.map((photo, i) => (
            <div key={photo.key} style={{ width: 128 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.src}
                alt={`Photo ${i + 1}`}
                style={{ ...thumb, width: 128, height: 96 }}
              />
              <select
                className="input"
                aria-label={`What photo ${i + 1} shows`}
                value={photo.stage}
                onChange={(e) =>
                  setPhotos((all) =>
                    all.map((p) =>
                      p.key === photo.key
                        ? { ...p, stage: e.target.value as PhotoStage }
                        : p,
                    ),
                  )
                }
                style={{ width: "100%", marginTop: 6 }}
              >
                {PHOTO_STAGES.map((stage) => (
                  <option key={stage}>{stage}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn ghost sm"
                aria-label={`Remove photo ${i + 1}`}
                onClick={() =>
                  setPhotos((all) => all.filter((p) => p.key !== photo.key))
                }
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length > 0) void addPhotos(files);
          }}
        />
        {photos.length < MAX_JOB_PHOTOS && (
          <button
            type="button"
            className="btn"
            style={{ marginTop: photos.length > 0 ? 8 : 0 }}
            disabled={busy !== null}
            onClick={() => input.current?.click()}
          >
            {busy === "photos" ? "Adding…" : "+ Add photos"}
          </button>
        )}
      </div>

      <details open={more} style={{ marginBottom: 14 }}>
        <summary style={{ cursor: "pointer", fontSize: 15, padding: "8px 0" }}>
          More about it (optional). This is what wins marks
        </summary>
        <div style={{ paddingTop: 8 }}>
          <TextField
            label="The building"
            value={form.building}
            onChange={set("building")}
            placeholder="e.g. Primary school, open during the work"
            style={{ marginBottom: 14 }}
          />
          <TextField
            label="The roof and materials"
            value={form.roof}
            onChange={set("roof")}
            placeholder="e.g. 420 m² of single ply on new insulation"
            style={{ marginBottom: 14 }}
          />
          <LongField
            label="A problem you solved"
            value={form.problem}
            onChange={set("problem")}
            maxLength={1000}
            placeholder="e.g. We found rotten decking on day two. We sent photos the same day, agreed a price and still finished on time."
          />
          <LongField
            label="What the client said"
            value={form.quote}
            onChange={set("quote")}
            maxLength={600}
            placeholder="Their own words, from an email or letter"
          />
          <div style={twoCol}>
            <TextField
              label="Who said it"
              value={form.quote_by}
              onChange={set("quote_by")}
              placeholder="e.g. Janet Ellis, Property Manager"
            />
            <TextField
              label="Architect or surveyor"
              value={form.architect}
              onChange={set("architect")}
            />
            <SelectField
              label="Listed building"
              value={form.listing}
              onChange={set("listing")}
              options={LISTINGS.map((l) => ({ value: l, label: l }))}
              placeholder="No, or not sure"
            />
          </div>
        </div>
      </details>

      {problem && (
        <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
          {problem}
        </p>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" className="btn primary" disabled={busy !== null}>
          {busy === "saving" ? "Saving…" : "Save job"}
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={busy === "saving"}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function LongField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  maxLength: number;
}) {
  return (
    <Field label={label} style={{ marginBottom: 14 }}>
      <textarea
        className="input"
        rows={3}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        style={{ width: "100%", height: "auto", resize: "vertical" }}
      />
    </Field>
  );
}
