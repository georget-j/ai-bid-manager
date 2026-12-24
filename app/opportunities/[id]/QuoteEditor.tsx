"use client";

// A short quote for a job the firm added. It types the work and the prices.

import Link from "next/link";
import {
  Field,
  SelectField,
  TextField,
  labelStyle,
} from "@/app/profile/fields";
import type { OwnJobKind } from "@/lib/own-jobs";
import {
  CUSTOMER_CHOICES,
  MAX_LINES,
  money,
  NOT_INCLUDED_IDEAS,
  quoteGaps,
  totals,
  VALID_DAYS,
  VAT_CHOICES,
  type Quote,
} from "@/lib/quote";
import { PaperworkDownload } from "./PaperworkDownload";
import { usePaperwork } from "./use-paperwork";

const gap = { marginBottom: 20 } as const;
const pair = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 16,
  ...gap,
} as const;

export function QuoteEditor({
  opportunityId,
  initial,
  kind,
  firmReady,
  locked,
}: {
  opportunityId: string;
  initial: Quote;
  kind: OwnJobKind;
  /** The firm's name and address, which go on every quote, are in My business. */
  firmReady: boolean;
  locked: boolean;
}) {
  const { form, change, save, status, error } = usePaperwork(
    opportunityId,
    "quote",
    initial,
  );
  const set =
    <K extends keyof Quote>(field: K) =>
    (value: Quote[K]) =>
      change({ ...form, [field]: value });

  const setLine = (i: number, part: Partial<Quote["lines"][number]>) =>
    set("lines")(form.lines.map((l, n) => (n === i ? { ...l, ...part } : l)));

  const sum = totals(form);
  const gaps = [
    ...quoteGaps(form),
    ...(firmReady
      ? []
      : ["Add your business name and address in My business."]),
  ];

  return (
    <details className="card fold" id="quote">
      <summary>Your quote{sum.net > 0 && `: ${money(sum.total)}`}</summary>
      <div className="fold-body">
        <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "0 0 20px" }}>
          For when they just want a price. You set every figure, and we lay it
          out with your logo and insurance.
        </p>

        <div style={pair}>
          <TextField
            label="Who is it for?"
            value={form.customer}
            onChange={set("customer")}
            placeholder="Their name"
          />
          <TextField
            label="Address of the job"
            value={form.address}
            onChange={set("address")}
          />
        </div>

        <div role="radiogroup" aria-label="What kind of customer?" style={gap}>
          <span style={{ ...labelStyle, marginBottom: 6 }}>
            What kind of customer?
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {CUSTOMER_CHOICES.map(({ value, label }) => {
              const on = form.customer_kind === value;
              return (
                <label key={value} className={on ? "choice on" : "choice"}>
                  <input
                    type="radio"
                    name="customer_kind"
                    checked={on}
                    onChange={() => set("customer_kind")(value)}
                  />
                  {label}
                </label>
              );
            })}
          </div>
          {form.customer_kind === "home" && (
            <p
              style={{
                fontSize: 15,
                color: "var(--ink-2)",
                margin: "10px 0 0",
              }}
            >
              Homeowners usually get 14 days to change their mind. We add the
              notice and the forms for that, so don&apos;t start early unless
              they sign to ask you to.
            </p>
          )}
          {form.customer_kind === "home_urgent" && (
            <p
              style={{
                fontSize: 15,
                color: "var(--ink-2)",
                margin: "10px 0 0",
              }}
            >
              Only if they rang and asked you to come for the repair. Quote
              separately for anything else you find, because they get 14 days to
              change their mind on that.
            </p>
          )}
        </div>

        <Field
          label="What will you do?"
          hint="One thing on each line."
          style={gap}
        >
          <textarea
            className="textarea"
            rows={5}
            value={form.scope}
            onChange={(e) => set("scope")(e.target.value)}
            placeholder={
              "Replace 12 slipped slates on the rear slope\nReseal the lead flashing around the chimney\nClear up and take the waste away"
            }
          />
        </Field>

        <fieldset style={{ border: 0, padding: 0, margin: "0 0 20px" }}>
          <legend style={{ ...labelStyle, marginBottom: 6 }}>Your price</legend>
          {form.lines.map((line, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 8,
                minWidth: 0,
              }}
            >
              <input
                className="input"
                aria-label={`Part ${i + 1}: what it is`}
                value={line.what}
                onChange={(e) => setLine(i, { what: e.target.value })}
                placeholder="e.g. Labour and materials"
                style={{ flex: "1 1 0", minWidth: 0 }}
              />
              <input
                className="input"
                aria-label={`Part ${i + 1}: price in pounds${form.vat === "none" ? "" : ", before VAT"}`}
                inputMode="decimal"
                value={line.amount}
                onChange={(e) => setLine(i, { amount: e.target.value })}
                placeholder="£"
                style={{ width: 104, flexShrink: 0, textAlign: "right" }}
              />
              {form.lines.length > 1 && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Take off part ${i + 1}`}
                  onClick={() =>
                    set("lines")(form.lines.filter((_, n) => n !== i))
                  }
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          {form.lines.length < MAX_LINES && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                set("lines")([...form.lines, { what: "", amount: "" }])
              }
            >
              Add another part
            </button>
          )}
        </fieldset>

        <SelectField
          label="VAT"
          hint={
            kind === "contractor"
              ? "If you and the main contractor are both VAT registered, it's usually the reverse charge. Ask them if you're not sure."
              : "Type your prices without VAT. We add it here."
          }
          value={form.vat}
          onChange={(v) => set("vat")(v as Quote["vat"])}
          options={VAT_CHOICES}
          placeholder="Choose…"
          style={gap}
        />
        {sum.net > 0 && (
          <p style={{ fontSize: 18, fontWeight: 600, ...gap }}>
            Total {money(sum.total)}
            {sum.vat > 0 && (
              <span
                style={{
                  fontSize: 15,
                  fontWeight: 400,
                  color: "var(--ink-2)",
                }}
              >
                {" "}
                including {money(sum.vat)} VAT
              </span>
            )}
          </p>
        )}

        <Field
          label="What's not included?"
          hint="Say it now, so nobody argues about it later. Tap one to add it."
          style={{ marginBottom: 10 }}
        >
          <textarea
            className="textarea"
            rows={3}
            value={form.not_included}
            onChange={(e) => set("not_included")(e.target.value)}
          />
        </Field>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, ...gap }}>
          {NOT_INCLUDED_IDEAS.filter(
            (idea) => !form.not_included.includes(idea),
          ).map((idea) => (
            <button
              key={idea}
              type="button"
              className="choice"
              style={{ background: "none", textAlign: "left" }}
              onClick={() =>
                set("not_included")(
                  [form.not_included.trim(), idea].filter(Boolean).join("\n"),
                )
              }
            >
              + {idea}
            </button>
          ))}
        </div>

        <div style={pair}>
          <TextField
            label="When can you do it?"
            value={form.start}
            onChange={set("start")}
            placeholder="e.g. Two days, from 18 January"
          />
          <TextField
            label="When do they pay?"
            value={form.payment}
            onChange={set("payment")}
            placeholder="e.g. Within 14 days of finishing"
          />
        </div>
        <div style={pair}>
          <TextField
            label="Guarantee, if you give one"
            value={form.guarantee}
            onChange={set("guarantee")}
            placeholder="e.g. 10 years on our work"
          />
          <TextField
            label="Your phone and email"
            value={form.contact}
            onChange={set("contact")}
          />
        </div>
        <Field label="How long is the price good for?">
          <select
            className="input"
            value={form.valid_days}
            onChange={(e) =>
              set("valid_days")(Number(e.target.value) as Quote["valid_days"])
            }
            style={{ width: "100%", maxWidth: 200 }}
          >
            {VALID_DAYS.map((days) => (
              <option key={days} value={days}>
                {days} days
              </option>
            ))}
          </select>
        </Field>

        {!firmReady && (
          <p style={{ fontSize: 15, margin: "20px 0 0" }}>
            Your business name and address go on the quote.{" "}
            <Link href="/profile" style={{ color: "var(--accent)" }}>
              Add them in My business
            </Link>
          </p>
        )}
        <PaperworkDownload
          opportunityId={opportunityId}
          file="quote"
          name="quote"
          gaps={gaps}
          locked={locked}
          save={save}
          status={status}
          error={error}
        />
      </div>
    </details>
  );
}
