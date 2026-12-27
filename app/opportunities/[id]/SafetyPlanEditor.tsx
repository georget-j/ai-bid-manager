"use client";

// The safety plan for one job. The firm picks the kind of work, then ticks what it
// will do about each danger. Nothing is ticked for it.

import { useState } from "react";
import { Field, TextField, labelStyle } from "@/app/profile/fields";
import { Tick } from "@/app/supplier-lists/ui";
import type { OwnJobKind } from "@/lib/own-jobs";
import { nameSafetyBody, type SafetyBody } from "@/lib/safety-body";
import {
  copyTicks,
  DANGERS,
  dangersFor,
  isAbsent,
  isTicked,
  planGaps,
  RUNNING,
  stepsFor,
  WORK_TYPES,
  type Danger,
  type SafetyPlan,
} from "@/lib/safety-plan";
import { PaperworkDownload } from "./PaperworkDownload";
import { usePaperwork } from "./use-paperwork";

const gap = { marginBottom: 20 } as const;
const pair = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 16,
  ...gap,
} as const;
const h3 = { fontSize: 17, fontWeight: 600, margin: "28px 0 4px" } as const;
const note = {
  fontSize: 15,
  color: "var(--ink-2)",
  margin: "0 0 12px",
} as const;

export function SafetyPlanEditor({
  opportunityId,
  initial,
  last,
  kind,
  safetyBody,
  locked,
}: {
  opportunityId: string;
  initial: SafetyPlan;
  /** The firm's latest plan for another job. */
  last: SafetyPlan | null;
  /** Null for a tender from Find work. */
  kind: OwnJobKind | null;
  /** Who accidents on this job are reported to. */
  safetyBody: SafetyBody;
  locked: boolean;
}) {
  const { form, change, save, status, error } = usePaperwork(
    opportunityId,
    "safety_plan",
    initial,
  );
  const [copied, setCopied] = useState(false);

  const set =
    <K extends keyof SafetyPlan>(field: K) =>
    (value: SafetyPlan[K]) =>
      change({ ...form, [field]: value });
  const toggle =
    (field: "work" | "controls" | "steps" | "not_here", id: string) =>
    (on: boolean) => {
      const all = form[field] as string[];
      change({
        ...form,
        [field]: on ? [...all, id] : all.filter((x) => x !== id),
      });
    };

  const gaps = planGaps(form);
  const dangers = dangersFor(form);
  const others = DANGERS.filter((d) => !dangers.includes(d));
  const canCopy =
    last !== null && !form.controls.length && !form.steps.length && !copied;

  const renderDanger = (danger: Danger) => {
    const ticked = danger.controls.filter((c) => form.controls.includes(c.id));
    const absent = isAbsent(danger, form);
    const state = absent
      ? "Not on this job"
      : ticked.length
        ? `✓ ${ticked.length} ticked`
        : "To do";
    return (
      <details key={danger.id} style={{ borderTop: "1px solid var(--border)" }}>
        <summary
          style={{
            cursor: "pointer",
            padding: "12px 0",
            fontSize: 16,
            fontWeight: 500,
          }}
        >
          {danger.title}
          <span
            style={{
              display: "block",
              paddingLeft: 16,
              fontSize: 14,
              fontWeight: 400,
              color: ticked.length ? "var(--success)" : "var(--muted)",
            }}
          >
            {state}
          </span>
        </summary>
        <div style={{ paddingBottom: 14 }}>
          {danger.controls.map((control) => (
            <Tick
              key={control.id}
              checked={form.controls.includes(control.id)}
              onChange={toggle("controls", control.id)}
              label={control.text}
            />
          ))}
          {danger.usual !== "all" && !ticked.length && (
            <Tick
              checked={absent}
              onChange={toggle("not_here", danger.id)}
              label="This isn’t a danger on this job"
            />
          )}
        </div>
      </details>
    );
  };

  return (
    <details className="card fold" id="safety-plan">
      <summary>
        Safety plan
        {form.work.length > 0 &&
          (gaps.length ? `: ${gaps.length} left to do` : ": ready to sign")}
      </summary>
      <div className="fold-body">
        <p style={note}>
          {kind === "contractor"
            ? "The main contractor writes the plan for the whole site, and asks you for a risk assessment and method statement for your part. This makes yours."
            : "The law asks for a construction phase plan before any building job starts, even a small repair on someone’s home. If you’re the only contractor or the main one, you write it. This makes it, with your risk assessment and method statement inside."}
        </p>

        <div role="group" aria-label="What kind of work is it?" style={gap}>
          <span style={{ ...labelStyle, marginBottom: 6 }}>
            What kind of work is it?
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {WORK_TYPES.map(({ id, label }) => {
              const on = form.work.includes(id);
              return (
                <label key={id} className={on ? "choice on" : "choice"}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => toggle("work", id)(e.target.checked)}
                  />
                  {label}
                </label>
              );
            })}
          </div>
          {canCopy && (
            <button
              type="button"
              className="btn"
              style={{ marginTop: 12 }}
              onClick={() => {
                change(copyTicks(form, last));
                setCopied(true);
              }}
            >
              Copy the ticks from my last plan
            </button>
          )}
          {copied && (
            <p role="status" style={{ ...note, margin: "12px 0 0" }}>
              Copied. Now check every tick is right for this job.
            </p>
          )}
        </div>

        {form.work.length > 0 && (
          <>
            <h3 style={h3}>The dangers</h3>
            <p style={note}>
              Tick only what you&apos;ll really do on this job. You&apos;ll be
              held to it.
            </p>
            {dangers.map(renderDanger)}
            {others.length > 0 && (
              <details style={{ borderTop: "1px solid var(--border)" }}>
                <summary
                  style={{
                    cursor: "pointer",
                    padding: "12px 0",
                    fontSize: 16,
                    color: "var(--accent)",
                  }}
                >
                  Less usual dangers for this work
                </summary>
                <div style={{ paddingLeft: 16 }}>
                  {others.map(renderDanger)}
                </div>
              </details>
            )}
            <Field
              label="Anything else about this job?"
              hint="Dangers that are only here, and what you'll do about them."
              style={{ marginTop: 12 }}
            >
              <textarea
                className="textarea"
                rows={3}
                value={form.other_dangers}
                onChange={(e) => set("other_dangers")(e.target.value)}
                placeholder="e.g. School next door. No deliveries from 8:30 to 9:15"
              />
            </Field>

            <h3 style={h3}>How you&apos;ll do it</h3>
            <p style={note}>Tick the steps. They go in the plan in order.</p>
            {stepsFor(form).map((step) => (
              <Tick
                key={step.id}
                checked={form.steps.includes(step.id)}
                onChange={toggle("steps", step.id)}
                label={step.text}
              />
            ))}
            <Field
              label="Other steps"
              hint="One on each line. They go after the ones above."
              style={{ marginTop: 12 }}
            >
              <textarea
                className="textarea"
                rows={3}
                value={form.other_steps}
                onChange={(e) => set("other_steps")(e.target.value)}
              />
            </Field>

            <h3 style={h3}>Each day on site</h3>
            {RUNNING.map((item) => (
              <Tick
                key={item.id}
                checked={form.controls.includes(item.id)}
                onChange={toggle("controls", item.id)}
                label={nameSafetyBody(item.text, safetyBody)}
              />
            ))}

            <h3 style={{ ...h3, marginBottom: 16 }}>Who, when and where</h3>
            <div style={pair}>
              <TextField
                label="Who is in charge on site?"
                value={form.in_charge}
                onChange={set("in_charge")}
              />
              <TextField
                label="Their phone number"
                value={form.phone}
                onChange={set("phone")}
              />
            </div>
            <div style={pair}>
              <TextField
                label="Start date"
                type="date"
                value={form.start_date}
                onChange={set("start_date")}
              />
              <TextField
                label="Finish date"
                type="date"
                value={form.finish_date}
                onChange={set("finish_date")}
              />
            </div>
            <TextField
              label="Who else will be on site?"
              value={form.people}
              onChange={set("people")}
              placeholder="e.g. Two of us, and Ribble Scaffolding on day one"
              style={gap}
            />
            <Field
              label="What has the customer told you about the building?"
              hint="Asbestos, weak spots, cables, anyone who needs extra care."
              style={gap}
            >
              <textarea
                className="textarea"
                rows={3}
                value={form.told}
                onChange={(e) => set("told")(e.target.value)}
              />
            </Field>
            <TextField
              label="Where can people use a toilet, wash and take a break?"
              value={form.toilets}
              onChange={set("toilets")}
              placeholder="e.g. Customer’s downstairs toilet, agreed with them"
              style={gap}
            />
            <div style={{ ...pair, marginBottom: 0 }}>
              <TextField
                label="Who does first aid?"
                value={form.first_aider}
                onChange={set("first_aider")}
              />
              <TextField
                label="Nearest A&E"
                value={form.hospital}
                onChange={set("hospital")}
              />
            </div>

            {dangers.some((d) => isTicked(d, form)) && (
              <p style={{ ...note, margin: "20px 0 0" }}>
                This is a starting point, not safety advice. Walk the site, read
                the plan through, and change it if the job changes. For anything
                you&apos;re unsure of, ask a safety adviser.
              </p>
            )}
            <PaperworkDownload
              opportunityId={opportunityId}
              file="safety-plan"
              name="safety plan"
              gaps={gaps}
              locked={locked}
              save={save}
              status={status}
              error={error}
            />
          </>
        )}
      </div>
    </details>
  );
}
