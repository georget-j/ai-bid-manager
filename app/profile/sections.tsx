"use client";

// The structurally rich profile sections — repeating rows, checklists, the
// per-line insurance grid. Simple tag/text sections stay in page.tsx.

import { LEGAL_FORM_OPTIONS } from "@/lib/copy";
import type { InsuranceLine } from "@/lib/procurement/types";
import {
  ChipToggleGroup,
  Field,
  SectionCard,
  SelectField,
  TagInput,
  TextField,
  hintStyle,
  labelStyle,
} from "./fields";
import {
  COMPANY_SIZE_BANDS,
  DELIVERY_MODELS,
  INSURANCE_LINE_LABELS,
  STANDARD_POLICIES,
  splitTags,
  type ProfileForm,
  type SectionTick,
} from "./form-state";

interface SectionProps {
  form: ProfileForm;
  update: (patch: Partial<ProfileForm>) => void;
  tick?: SectionTick;
}

const twoCol: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 16,
  marginBottom: 20,
};

// ── Your business ─────────────────────────────────────────────────────────────

export function BusinessSection({
  form,
  update,
  enriching,
  enrichNote,
  onEnrich,
}: SectionProps & {
  enriching: boolean;
  enrichNote: string | null;
  onEnrich: () => void;
}) {
  return (
    <SectionCard title="Your business">
      <TextField
        label="Business name (required)"
        value={form.name}
        onChange={(v) => update({ name: v })}
        placeholder="e.g. Hill Street Roofing Ltd"
        required
        style={{ marginBottom: 20 }}
      />
      <TextField
        label="Company number"
        hint="We can look up your address for you. Leave this empty if you're a sole trader."
        value={form.company_number}
        onChange={(v) => update({ company_number: v })}
        placeholder="e.g. 09876543"
        style={{ marginBottom: 12 }}
      />

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <button
          type="button"
          className="btn"
          onClick={onEnrich}
          disabled={enriching}
        >
          {enriching ? "Looking up…" : "Fill in from Companies House"}
        </button>
        {enrichNote && (
          <span style={{ fontSize: 14, color: "var(--muted)" }}>
            {enrichNote}
          </span>
        )}
      </div>

      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>Registered address</label>
        <div style={{ display: "grid", gap: 8 }}>
          <input
            className="input"
            value={form.address_line1}
            onChange={(e) => update({ address_line1: e.target.value })}
            placeholder="Address line 1"
            aria-label="Address line 1"
            style={{ width: "100%" }}
          />
          <input
            className="input"
            value={form.address_line2}
            onChange={(e) => update({ address_line2: e.target.value })}
            placeholder="Address line 2 (optional)"
            aria-label="Address line 2"
            style={{ width: "100%" }}
          />
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
              gap: 8,
            }}
          >
            <input
              className="input"
              value={form.address_city}
              onChange={(e) => update({ address_city: e.target.value })}
              placeholder="Town or city"
              aria-label="Town or city"
            />
            <input
              className="input"
              value={form.address_postcode}
              onChange={(e) => update({ address_postcode: e.target.value })}
              placeholder="Postcode"
              aria-label="Postcode"
            />
            <input
              className="input"
              value={form.address_country}
              onChange={(e) => update({ address_country: e.target.value })}
              placeholder="Country"
              aria-label="Country"
            />
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

// ── Registered details ────────────────────────────────────────────────────────

export function RegisteredDetailsSection({ form, update, tick }: SectionProps) {
  return (
    <SectionCard title="Registered details" tick={tick}>
      <TextField
        label="VAT number"
        value={form.vat_number}
        onChange={(v) => update({ vat_number: v })}
        placeholder="e.g. GB123456789"
        style={{ marginBottom: 20 }}
      />

      <div style={twoCol}>
        <TextField
          label="Incorporation date"
          type="date"
          value={form.incorporation_date}
          onChange={(v) => update({ incorporation_date: v })}
        />
        <SelectField
          label="Legal form"
          value={form.legal_form}
          onChange={(v) => update({ legal_form: v })}
          options={LEGAL_FORM_OPTIONS}
        />
      </div>

      <TextField
        label="Website"
        value={form.website}
        onChange={(v) => update({ website: v })}
        placeholder="e.g. https://www.example.co.uk"
        style={{ marginBottom: 20 }}
      />

      <TagInput
        label="SIC codes"
        hint={
          <>
            What Companies House says your business does.{" "}
            <a
              href="https://resources.companieshouse.gov.uk/sic/"
              target="_blank"
              rel="noreferrer"
              style={{ color: "var(--accent)" }}
            >
              Find yours on the gov.uk SIC code list
            </a>
            .
          </>
        }
        value={form.sic_codes}
        onChange={(v) => update({ sic_codes: v })}
        placeholder="e.g. 43910, 43999"
      />

      <TagInput
        label="Trading names"
        hint="Other names you trade under, if any."
        value={form.trading_names}
        onChange={(v) => update({ trading_names: v })}
        placeholder="e.g. Hill Street Roofing"
      />
    </SectionCard>
  );
}

// ── Capacity and people ────────────────────────────────────────────────────────

export function CapacityPeopleSection({ form, update, tick }: SectionProps) {
  return (
    <SectionCard title="Capacity and people" tick={tick}>
      <div style={twoCol}>
        <SelectField
          label="Company size"
          value={form.company_size_band}
          onChange={(v) => update({ company_size_band: v })}
          options={COMPANY_SIZE_BANDS.map((b) => ({ value: b, label: b }))}
          placeholder="Select size…"
        />
        <TextField
          label="Year established"
          type="number"
          value={form.year_established}
          onChange={(v) => update({ year_established: v })}
          placeholder="e.g. 2014"
        />
      </div>

      <div style={twoCol}>
        <TextField
          label="Annual turnover (£)"
          hint="Used to flag opportunities where the contract value may exceed your financial-standing capacity."
          type="number"
          value={form.annual_turnover}
          onChange={(v) => update({ annual_turnover: v })}
          placeholder="e.g. 2400000"
        />
        <TextField
          label="Number of employees"
          type="number"
          value={form.employee_count}
          onChange={(v) => update({ employee_count: v })}
          placeholder="e.g. 24"
        />
      </div>

      <div style={{ marginBottom: 20 }}>
        <ChipToggleGroup
          label="Delivery models"
          options={DELIVERY_MODELS}
          selected={splitTags(form.delivery_models)}
          onToggle={(model) => {
            const current = splitTags(form.delivery_models);
            const next = current.includes(model)
              ? current.filter((m) => m !== model)
              : [...current, model];
            update({ delivery_models: next.join(", ") });
          }}
        />
      </div>

      <div>
        <label style={labelStyle}>Key people</label>
        <p style={hintStyle}>
          The people buyers ask about — directors, leads, named contacts. Rows
          need both a name and a role to be saved.
        </p>
        {form.key_people.map((person, i) => (
          <div
            key={i}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr auto",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <input
              className="input"
              value={person.name}
              onChange={(e) =>
                update({
                  key_people: form.key_people.map((p, idx) =>
                    idx === i ? { ...p, name: e.target.value } : p,
                  ),
                })
              }
              placeholder="Name"
              aria-label={`Person ${i + 1} name`}
            />
            <input
              className="input"
              value={person.role}
              onChange={(e) =>
                update({
                  key_people: form.key_people.map((p, idx) =>
                    idx === i ? { ...p, role: e.target.value } : p,
                  ),
                })
              }
              placeholder="Role, e.g. Managing Director"
              aria-label={`Person ${i + 1} role`}
            />
            <button
              type="button"
              className="btn ghost sm"
              onClick={() =>
                update({
                  key_people: form.key_people.filter((_, idx) => idx !== i),
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn ghost sm"
          onClick={() =>
            update({
              key_people: [...form.key_people, { name: "", role: "", bio: "" }],
            })
          }
        >
          + Add a person
        </button>
      </div>
    </SectionCard>
  );
}

// ── Insurance ──────────────────────────────────────────────────────────────────

/** What every roofer needs: how much cover, and when it runs out. */
export function InsuranceSection({ form, update }: SectionProps) {
  return (
    <SectionCard
      title="Insurance"
      hint="Most councils ask for this. We use it in your answers."
    >
      <InsuranceLines
        form={form}
        update={update}
        lines={["public_liability", "employers_liability"]}
        fields={["amount", "expires_at"]}
      />
    </SectionCard>
  );
}

export function MoreInsuranceSection({ form, update }: SectionProps) {
  return (
    <SectionCard title="More about your insurance">
      <InsuranceLines
        form={form}
        update={update}
        lines={["professional_indemnity"]}
        fields={["amount", "expires_at", "insurer", "policy_number"]}
      />
      <InsuranceLines
        form={form}
        update={update}
        lines={["public_liability", "employers_liability"]}
        fields={["insurer", "policy_number"]}
      />
    </SectionCard>
  );
}

const INSURANCE_FIELDS = {
  amount: { label: "Cover (£)", type: "number", placeholder: "e.g. 5000000" },
  expires_at: { label: "Runs out on", type: "date", placeholder: undefined },
  insurer: { label: "Insurer", type: "text", placeholder: "e.g. Hiscox" },
  policy_number: {
    label: "Policy number",
    type: "text",
    placeholder: "e.g. PL-00123",
  },
} as const;

function InsuranceLines({
  form,
  update,
  lines,
  fields,
}: SectionProps & {
  lines: InsuranceLine[];
  fields: (keyof typeof INSURANCE_FIELDS)[];
}) {
  return lines.map((line) => (
    <div key={line} style={{ marginBottom: 16 }}>
      <div
        style={{
          fontSize: 15,
          fontWeight: 600,
          color: "var(--ink)",
          marginBottom: 6,
        }}
      >
        {INSURANCE_LINE_LABELS[line]}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 8,
        }}
      >
        {fields.map((name) => {
          const field = INSURANCE_FIELDS[name];
          return (
            <Field key={name} label={field.label}>
              <input
                className="input"
                type={field.type}
                value={form.insurance[line][name]}
                onChange={(e) =>
                  update({
                    insurance: {
                      ...form.insurance,
                      [line]: {
                        ...form.insurance[line],
                        [name]: e.target.value,
                      },
                    },
                  })
                }
                placeholder={field.placeholder}
                aria-label={`${INSURANCE_LINE_LABELS[line]}: ${field.label}`}
                style={{ width: "100%" }}
              />
            </Field>
          );
        })}
      </div>
    </div>
  ));
}

// ── Policies and compliance ────────────────────────────────────────────────────

export function PoliciesSection({ form, update, tick }: SectionProps) {
  const byName = new Map(
    form.policies.map((p) => [p.name.trim().toLowerCase(), p]),
  );
  const standardKeys = new Set(STANDARD_POLICIES.map((n) => n.toLowerCase()));
  // Policies saved earlier (or suggested by AI) that aren't in the standard
  // checklist still render, so unticking — not silent data loss — removes them.
  const extras = form.policies.filter(
    (p) => !standardKeys.has(p.name.trim().toLowerCase()),
  );

  const togglePolicy = (name: string, on: boolean) => {
    if (on) {
      update({
        policies: [
          ...form.policies,
          { name, last_reviewed: "", document_id: "" },
        ],
      });
    } else {
      update({
        policies: form.policies.filter(
          (p) => p.name.trim().toLowerCase() !== name.trim().toLowerCase(),
        ),
      });
    }
  };

  const setReviewed = (name: string, date: string) =>
    update({
      policies: form.policies.map((p) =>
        p.name.trim().toLowerCase() === name.trim().toLowerCase()
          ? { ...p, last_reviewed: date }
          : p,
      ),
    });

  const policyRow = (name: string) => {
    const entry = byName.get(name.trim().toLowerCase());
    return (
      <div
        key={name}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "6px 0",
          borderBottom: "1px solid var(--border)",
          flexWrap: "wrap",
        }}
      >
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 15,
            color: "var(--ink)",
            cursor: "pointer",
            flex: "1 1 220px",
          }}
        >
          <input
            type="checkbox"
            checked={!!entry}
            onChange={(e) => togglePolicy(name, e.target.checked)}
          />
          {name} policy
        </label>
        {entry && (
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 14,
              color: "var(--muted)",
            }}
          >
            Last reviewed
            <input
              className="input"
              type="date"
              value={entry.last_reviewed}
              onChange={(e) => setReviewed(name, e.target.value)}
              aria-label={`${name} policy last reviewed`}
              style={{ padding: "4px 8px", fontSize: 14 }}
            />
          </span>
        )}
      </div>
    );
  };

  return (
    <SectionCard
      title="Policies and compliance"
      tick={tick}
      hint="Tick the written policies you keep up to date — tenders routinely ask for these, with the date each was last reviewed."
    >
      <div style={{ marginBottom: 16 }}>
        {STANDARD_POLICIES.map((name) => policyRow(name))}
        {extras.map((p) => policyRow(p.name))}
      </div>

      <SelectField
        label="Do you have a carbon reduction plan?"
        hint="Larger public-sector contracts ask for one — answering no is fine, it just tells us what to flag."
        value={form.carbon_reduction_plan}
        onChange={(v) => update({ carbon_reduction_plan: v })}
        options={[
          { value: "yes", label: "Yes" },
          { value: "no", label: "No" },
        ]}
        placeholder="Not answered yet"
      />
    </SectionCard>
  );
}

// ── Manufacturer approvals ─────────────────────────────────────────────────────

export function ApprovalsSection({ form, update }: SectionProps) {
  const rows = form.manufacturer_approvals;
  const today = new Date().toISOString().slice(0, 10);
  const change = (i: number, patch: Partial<(typeof rows)[number]>) =>
    update({
      manufacturer_approvals: rows.map((row, idx) =>
        idx === i ? { ...row, ...patch } : row,
      ),
    });
  return (
    <SectionCard
      title="Manufacturer approvals"
      hint="Makers who have approved you to install their roofs. Many flat roofing jobs and long guarantees need one."
    >
      {rows.map((row, i) => (
        <div
          key={i}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 12,
            alignItems: "end",
            paddingBottom: 14,
            marginBottom: 14,
            borderBottom: "1px solid var(--border)",
          }}
        >
          <TextField
            label="Manufacturer"
            value={row.manufacturer}
            onChange={(v) => change(i, { manufacturer: v })}
            placeholder="e.g. Bauder"
          />
          <TextField
            label="What it covers"
            value={row.system}
            onChange={(v) => change(i, { system: v })}
            placeholder="e.g. felt roofs"
          />
          <TextField
            label={
              row.expires_at && row.expires_at < today
                ? "Ran out on"
                : "Runs out on"
            }
            type="date"
            value={row.expires_at}
            onChange={(v) => change(i, { expires_at: v })}
          />
          <button
            type="button"
            className="btn ghost"
            aria-label={`Remove ${row.manufacturer || "this approval"}`}
            onClick={() =>
              update({
                manufacturer_approvals: rows.filter((_, idx) => idx !== i),
              })
            }
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn"
        onClick={() =>
          update({
            manufacturer_approvals: [
              ...rows,
              { manufacturer: "", system: "", expires_at: "" },
            ],
          })
        }
      >
        + Add a manufacturer
      </button>
    </SectionCard>
  );
}

// ── Frameworks and memberships ─────────────────────────────────────────────────

export function FrameworksSection({ form, update, tick }: SectionProps) {
  return (
    <SectionCard
      title="Frameworks and memberships"
      tick={tick}
      hint="Framework places (like G-Cloud) and trade-body memberships strengthen your bids — and some routes to buyers only open through them."
    >
      <div style={{ marginBottom: 20 }}>
        <label style={labelStyle}>Framework places</label>
        <p style={hintStyle}>
          Each framework you hold a place on, with its reference and expiry if
          you have them.
        </p>
        {form.frameworks.map((framework, i) => (
          <div
            key={i}
            style={{
              display: "grid",
              gridTemplateColumns: "2fr 1fr 1fr auto",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <input
              className="input"
              value={framework.name}
              onChange={(e) =>
                update({
                  frameworks: form.frameworks.map((f, idx) =>
                    idx === i ? { ...f, name: e.target.value } : f,
                  ),
                })
              }
              placeholder="Framework, e.g. council roofing framework"
              aria-label={`Framework ${i + 1} name`}
            />
            <input
              className="input"
              value={framework.reference}
              onChange={(e) =>
                update({
                  frameworks: form.frameworks.map((f, idx) =>
                    idx === i ? { ...f, reference: e.target.value } : f,
                  ),
                })
              }
              placeholder="Reference"
              aria-label={`Framework ${i + 1} reference`}
            />
            <input
              className="input"
              type="date"
              value={framework.expires_at}
              onChange={(e) =>
                update({
                  frameworks: form.frameworks.map((f, idx) =>
                    idx === i ? { ...f, expires_at: e.target.value } : f,
                  ),
                })
              }
              aria-label={`Framework ${i + 1} expiry date`}
            />
            <button
              type="button"
              className="btn ghost sm"
              onClick={() =>
                update({
                  frameworks: form.frameworks.filter((_, idx) => idx !== i),
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn ghost sm"
          onClick={() =>
            update({
              frameworks: [
                ...form.frameworks,
                { name: "", reference: "", expires_at: "" },
              ],
            })
          }
        >
          + Add a framework
        </button>
      </div>

      <TagInput
        label="Memberships"
        hint="Trade bodies and associations you belong to."
        value={form.memberships}
        onChange={(v) => update({ memberships: v })}
        placeholder="e.g. NFRC, Federation of Master Builders"
      />
    </SectionCard>
  );
}
