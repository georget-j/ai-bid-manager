"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Field, SelectField, TextField } from "@/app/profile/fields";
import { Choices } from "@/components/Choices";
import {
  offerTotals,
  PRICE_PARTS,
  type Offer,
  type PartKey,
} from "@/lib/posted-jobs";
import { money, VAT_CHOICES } from "@/lib/quote";

const gap = { marginBottom: 20 } as const;
const pair = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: 16,
  ...gap,
} as const;

export function OfferForm({
  jobId,
  initial,
  sent,
  sealed,
  warning,
}: {
  jobId: string;
  initial: Offer;
  /** The customer already has a reply from this firm. */
  sent: boolean;
  /** The customer can't open prices until the deadline. */
  sealed: boolean;
  warning: string | null;
}) {
  const router = useRouter();
  const [offer, setOffer] = useState(initial);
  const [editing, setEditing] = useState(!sent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set =
    <K extends keyof Offer>(field: K) =>
    (value: Offer[K]) =>
      setOffer((o) => ({ ...o, [field]: value }));
  const setPart = (key: PartKey) => (value: string) =>
    setOffer((o) => ({ ...o, parts: { ...o.parts, [key]: value } }));

  async function send(init: RequestInit, stillSent: boolean) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/opportunities/${jobId}/offer`, init).catch(
      () => null,
    );
    if (res?.ok) {
      setEditing(!stillSent);
      router.refresh();
    } else {
      const data = (await res?.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(data?.error ?? "That didn't send. Try again.");
    }
    setBusy(false);
  }

  const problem = error && (
    <p role="alert" style={{ color: "var(--danger)", marginBottom: 12 }}>
      {error}
    </p>
  );
  const { total } = offerTotals(offer);
  const pricing = offer.type === "price";

  if (!editing) {
    return (
      <>
        <p style={{ marginBottom: 14 }}>
          {pricing
            ? `You sent ${money(total)}. `
            : "You asked to see the job first. "}
          {sealed && pricing
            ? "They'll see it after the deadline."
            : "The customer can see it now."}{" "}
          If they share their details, we&apos;ll show them here, on Home and on
          My bids.
        </p>
        {problem}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <button className="btn" onClick={() => setEditing(true)}>
            {pricing ? "Change it" : "Change it or add a price"}
          </button>
          <button
            className="btn ghost"
            disabled={busy}
            onClick={() => {
              if (confirm("Take your reply back? The customer won't see it."))
                void send({ method: "DELETE" }, false);
            }}
          >
            Take it back
          </button>
        </div>
      </>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void send(
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(offer),
          },
          true,
        );
      }}
    >
      {warning && (
        <p style={{ color: "var(--warn)", fontWeight: 500, ...gap }}>
          {warning}{" "}
          <Link href="/profile" style={{ color: "var(--accent)" }}>
            Update your cover
          </Link>
        </p>
      )}
      <Choices
        label="What can you give them now?"
        name="type"
        options={[
          { value: "price", label: "A price" },
          { value: "visit", label: "I need to see it first" },
        ]}
        value={offer.type}
        onChange={set("type")}
      />
      {pricing && (
        <>
          <p style={{ color: "var(--ink-2)", marginBottom: 12 }}>
            Before VAT. Every firm fills in the same parts. Leave one empty if
            your price doesn&apos;t cover it.
          </p>
          <div style={pair}>
            {PRICE_PARTS.map((p) => (
              <TextField
                key={p.key}
                label={p.label}
                value={offer.parts[p.key]}
                onChange={setPart(p.key)}
                placeholder="£"
              />
            ))}
          </div>
          <SelectField
            label="VAT"
            value={offer.vat}
            onChange={(v) => set("vat")(v as Offer["vat"])}
            options={VAT_CHOICES}
            style={gap}
          />
          <p style={{ fontSize: 20, fontWeight: 700, ...gap }}>
            Total {money(Number.isFinite(total) ? total : 0)}
          </p>
          <TextField
            label="What isn't included?"
            value={offer.not_included}
            onChange={set("not_included")}
            placeholder="e.g. Replacing rotten timber found once the roof is open"
            style={gap}
          />
          <div style={pair}>
            <TextField
              label="When could you start, and how long will it take?"
              value={offer.start}
              onChange={set("start")}
              placeholder="e.g. Early March, 5 days"
            />
            <TextField
              label="Guarantee"
              value={offer.guarantee}
              onChange={set("guarantee")}
              placeholder="e.g. 10 years on our work"
            />
          </div>
        </>
      )}
      <Field label="Message to the customer (optional)" style={gap}>
        <textarea
          className="textarea"
          rows={3}
          value={offer.message}
          onChange={(e) => set("message")(e.target.value)}
        />
      </Field>
      <div style={pair}>
        <TextField
          label="Who should they ask for?"
          value={offer.contact}
          onChange={set("contact")}
        />
        <TextField label="Phone" value={offer.phone} onChange={set("phone")} />
        <TextField label="Email" value={offer.email} onChange={set("email")} />
      </div>
      <p style={{ fontSize: 15, color: "var(--ink-2)", marginBottom: 14 }}>
        They&apos;ll also see your firm&apos;s name, company number, insurance,
        accreditations and up to three past jobs, without who they were for.
      </p>
      {problem}
      <button type="submit" className="btn primary" disabled={busy}>
        {busy ? "Sending…" : pricing ? "Send your price" : "Ask to see it"}
      </button>
    </form>
  );
}
