"use client";

// The organisation profile — one page holding everything we know about the
// business: what it does, its registered details, money, insurance,
// credentials, people, policies and preferences. Every field feeds matching,
// bid/no-bid scoring or compliance checks somewhere in the app.
//
// Completeness comes from lib/setup-flow.ts (the same numbers as the home
// checklist); all form/state conversions live in ./form-state.ts.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLeaveWarning } from "@/components/use-leave-warning";
import { ProfileAiFill } from "@/components/ProfileAiFill";
import { TRADES, selectedTrades, toggleTrade } from "@/lib/trades";
import { ROOF_KINDS, pickedRoofKinds, toggleRoofKind } from "@/lib/firm-jobs";
import { BUSINESS_TABS, PageTabs } from "@/components/PageTabs";
import {
  ChipToggleGroup,
  SectionCard,
  SelectField,
  TagInput,
  TextField,
} from "./fields";
import {
  ApprovalsSection,
  BusinessSection,
  CapacityPeopleSection,
  FrameworksSection,
  InsuranceSection,
  MoreInsuranceSection,
  PoliciesSection,
  RegisteredDetailsSection,
} from "./sections";
import {
  applyAiFields,
  applyRegisterEnrichment,
  computeSectionTicks,
  newProfileForm,
  formProblem,
  formToCompleteness,
  formToPayload,
  DELIVERY_MODELS,
  rowToForm,
  splitTags,
  ORG_TYPES,
  UK_REGIONS,
  type ProfileForm,
} from "./form-state";

/** What a new firm is asked, one step at a time. */
const SETUP_STEPS = [
  "Your business",
  "The jobs you want",
  "Your insurance",
  "Your certificates",
];

export default function ProfilePage() {
  const [form, setForm] = useState<ProfileForm>(newProfileForm);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** Changed since it was last saved. */
  const [dirty, setDirty] = useState(false);
  useLeaveWarning(dirty);
  const [loading, setLoading] = useState(true);
  /** Never show an empty form instead: saving it would wipe what is stored. */
  const [loadFailed, setLoadFailed] = useState(false);
  const [canLookUp, setCanLookUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enriching, setEnriching] = useState(false);
  const [enrichNote, setEnrichNote] = useState<string | null>(null);
  // A new firm goes through the steps. Once it has details, it sees one page.
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => {
        if (!r.ok) throw new Error(`Profile did not load (${r.status})`);
        return r.json();
      })
      .then(
        (data: {
          profile: Record<string, unknown> | null;
          canLookUp: boolean;
        }) => {
          if (data.profile) setForm(rowToForm(data.profile));
          else if (!window.location.hash) setStep(0);
          setCanLookUp(data.canLookUp);
        },
      )
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, []);

  // Other pages link to sections that are shut, so open the one asked for.
  useEffect(() => {
    if (loading || !window.location.hash) return;
    const target = document.getElementById(window.location.hash.slice(1));
    const section = target?.closest("details");
    if (!target || !section) return;
    section.open = true;
    target.scrollIntoView();
  }, [loading]);

  /** Merge a partial change into the form and mark it unsaved. */
  const update = useCallback((patch: Partial<ProfileForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setSaved(false);
    setDirty(true);
  }, []);

  /** AI proposals are draft-only: they merge into the form here and the user
   * still presses Save profile — ProfileAiFill never writes to the server. */
  const handleAiApply = useCallback((fields: Record<string, unknown>) => {
    setForm((f) => applyAiFields(f, fields));
    setSaved(false);
    setDirty(true);
  }, []);

  async function enrichFromRegisters() {
    if (!form.company_number && !form.charity_number) {
      setEnrichNote("Enter a company or charity number first.");
      return;
    }
    setEnriching(true);
    setEnrichNote(null);
    try {
      const res = await fetch("/api/profile/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyNumber: form.company_number || undefined,
          charityNumber: form.charity_number || undefined,
        }),
      });
      const body = (await res.json()) as {
        enrichment?: Parameters<typeof applyRegisterEnrichment>[1];
        error?: string;
      };
      const enrichment = body.enrichment;
      if (!res.ok || !enrichment) {
        setEnrichNote(body.error ?? "Lookup failed.");
      } else {
        setForm((f) => applyRegisterEnrichment(f, enrichment));
        setEnrichNote(
          (enrichment.notes ?? []).join(" ") || "Updated from registers.",
        );
        setSaved(false);
        setDirty(true);
      }
    } catch {
      setEnrichNote("Network error.");
    } finally {
      setEnriching(false);
    }
  }

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaved(false);
    // The browser can't point at a box inside a shut section, so open it first.
    const wrong = e.currentTarget.querySelector<HTMLInputElement>(
      "input:invalid, select:invalid",
    );
    if (wrong) {
      const section = wrong.closest("details");
      if (section) section.open = true;
      wrong.reportValidity();
      return;
    }
    if (!form.name.trim()) {
      setError("Add your business name first.");
      return;
    }
    const problem = formProblem(form);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formToPayload(form)),
      });

      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "We couldn't save that. Please try again.");
        return;
      }
      setDirty(false);
      if (step !== null) {
        setStep(step + 1);
        window.scrollTo(0, 0);
      } else {
        setSaved(true);
      }
    } catch {
      setError("Network error — please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div style={{ maxWidth: 760, paddingTop: 48, textAlign: "center" }}>
        <p style={{ color: "var(--muted)", fontSize: 16 }}>Loading…</p>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div style={{ maxWidth: 640 }} role="alert">
        <div
          className="page-head"
          style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
        >
          <h1>We couldn&apos;t load your details</h1>
          <p className="subtitle">
            Nothing is lost. Check your connection and try again.
          </p>
        </div>
        <button
          type="button"
          className="btn primary"
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
      </div>
    );
  }

  if (step === SETUP_STEPS.length) {
    return (
      <div style={{ maxWidth: 640 }}>
        <div
          className="page-head"
          style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
        >
          <h1>You&apos;re set up</h1>
          <p className="subtitle">
            We can now show you the jobs that suit {form.name}. Before you
            answer one, add a few past jobs and your policies: we write your
            answers from them.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/my-opportunities" className="btn primary">
            See jobs that suit you
          </Link>
          <Link href="/documents" className="btn">
            Add past jobs and policies
          </Link>
        </div>
      </div>
    );
  }

  const ticks = computeSectionTicks(formToCompleteness(form));
  const inSetup = step !== null;
  /** In the steps, one section at a time. Afterwards, all of them. */
  const shows = (n: number) => !inSetup || step === n;

  return (
    <div style={{ maxWidth: 760 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>My business</h1>
        <p className="subtitle">
          Fill this in once. We use it to find jobs that suit you and to write
          your answers. Only your business name is required.
        </p>
      </div>
      {inSetup ? (
        <div>
          <div style={{ fontSize: 15, color: "var(--muted)" }}>
            Step {step + 1} of {SETUP_STEPS.length}: {SETUP_STEPS[step]}
          </div>
          <div className="steps-line" aria-hidden>
            <div style={{ width: `${(step / SETUP_STEPS.length) * 100}%` }} />
          </div>
        </div>
      ) : (
        <PageTabs tabs={BUSINESS_TABS} />
      )}

      {/* Draft-only AI fill: applies into the form below; Save still decides.
          Left out of set-up, when there are no documents or website to read. */}
      {!inSetup && (
        <ProfileAiFill
          profile={form as unknown as Record<string, unknown>}
          onApply={handleAiApply}
        />
      )}

      <form onSubmit={handleSave} noValidate>
        {shows(0) && (
          <BusinessSection
            form={form}
            update={update}
            canLookUp={canLookUp}
            enriching={enriching}
            enrichNote={enrichNote}
            onEnrich={enrichFromRegisters}
          />
        )}

        {/* Geography and contract value */}
        {shows(1) && (
          <SectionCard title="The jobs you want">
            <div style={{ marginBottom: 20 }}>
              <ChipToggleGroup
                label="Where you work"
                options={UK_REGIONS}
                selected={splitTags(form.regions)}
                onToggle={(region) => {
                  const current = splitTags(form.regions);
                  const next = current.includes(region)
                    ? current.filter((r) => r !== region)
                    : [...current, region];
                  update({ regions: next.join(", ") });
                }}
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <ChipToggleGroup
                label="Kinds of roof"
                hint="Leave blank if you do most kinds. Picking churches also finds repairs that don't say roof in the title."
                options={ROOF_KINDS}
                selected={pickedRoofKinds(splitTags(form.services))}
                onToggle={(kind) =>
                  update({
                    services: toggleRoofKind(
                      splitTags(form.services),
                      kind,
                    ).join(", "),
                  })
                }
              />
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: 16,
              }}
            >
              <TextField
                label="Smallest job (£)"
                type="number"
                value={form.min_contract_value}
                onChange={(v) => update({ min_contract_value: v })}
                placeholder="e.g. 5000"
              />
              <TextField
                label="Biggest job (£)"
                type="number"
                value={form.max_contract_value}
                onChange={(v) => update({ max_contract_value: v })}
                placeholder="e.g. 250000"
              />
            </div>
            {!inSetup && (
              <div style={{ marginTop: 20 }}>
                <TagInput
                  label="Words to leave out"
                  hint="We leave out jobs with these words in the title. Put a comma between each one."
                  value={form.excluded_keywords}
                  onChange={(v) => update({ excluded_keywords: v })}
                  placeholder="e.g. asbestos, solar"
                />
              </div>
            )}
          </SectionCard>
        )}

        {shows(2) && <InsuranceSection form={form} update={update} />}

        {shows(3) && (
          <SectionCard title="Safety and quality certificates">
            <TagInput
              label="Safety certificates and trade schemes"
              hint="Put a comma between each one."
              value={form.accreditations}
              onChange={(v) => update({ accreditations: v })}
              placeholder="e.g. CHAS, Constructionline Gold, TrustMark"
            />
            <TagInput
              label="ISO certificates"
              hint="Only if you have them."
              value={form.certifications}
              onChange={(v) => update({ certifications: v })}
              placeholder="e.g. ISO 9001, ISO 45001"
            />
          </SectionCard>
        )}

        {shows(3) && <ApprovalsSection form={form} update={update} />}

        {!inSetup && (
          <details
            className="fold"
            style={{ borderTop: "1px solid var(--border)" }}
          >
            <summary>
              More details (optional). Useful for bigger contracts
            </summary>

            <RegisteredDetailsSection
              form={form}
              update={update}
              tick={ticks.registered}
            />

            {/* Capacity and people */}
            <CapacityPeopleSection
              form={form}
              update={update}
              tick={ticks.capacity}
            />

            <MoreInsuranceSection form={form} update={update} />

            <SectionCard title="Social value">
              <TagInput
                label="What you do for the local area"
                hint="Many councils give marks for this."
                value={form.social_value}
                onChange={(v) => update({ social_value: v })}
                placeholder="e.g. local apprentices, waste recycling, local suppliers"
              />
            </SectionCard>

            {/* Policies and compliance */}
            <PoliciesSection
              form={form}
              update={update}
              tick={ticks.policies}
            />

            {/* Frameworks and memberships */}
            <FrameworksSection
              form={form}
              update={update}
              tick={ticks.frameworks}
            />

            {/* Buyer preferences */}
            <SectionCard title="Buyers" tick={ticks.buyers}>
              <TagInput
                label="Buyers you like working for"
                hint="We put their jobs higher in Best for you."
                value={form.preferred_buyers}
                onChange={(v) => update({ preferred_buyers: v })}
                placeholder="e.g. Leeds City Council, a local housing association"
              />
              <TagInput
                label="Buyers to leave out"
                hint="We won't suggest their jobs."
                value={form.excluded_buyers}
                onChange={(v) => update({ excluded_buyers: v })}
                placeholder="e.g. a council you don't want to work for"
              />
            </SectionCard>
          </details>
        )}

        {!inSetup && (
          <details
            className="fold"
            style={{ borderTop: "1px solid var(--border)" }}
          >
            <summary>Other trades, search words and grants</summary>

            <SectionCard
              title="Your trade"
              hint="Roofing is picked for you. If you also want work in other trades, pick those too. This fills in the search words below, which you can edit."
            >
              <ChipToggleGroup
                label="Trades"
                options={TRADES.map((t) => t.label)}
                selected={selectedTrades(splitTags(form.cpv_codes)).map(
                  (t) => t.label,
                )}
                onToggle={(label) => {
                  const trade = TRADES.find((t) => t.label === label);
                  if (!trade) return;
                  const next = toggleTrade(
                    {
                      cpv_codes: splitTags(form.cpv_codes),
                      services: splitTags(form.services),
                      keywords: splitTags(form.keywords),
                    },
                    trade.id,
                  );
                  update({
                    cpv_codes: next.cpv_codes.join(", "),
                    services: next.services.join(", "),
                    keywords: next.keywords.join(", "),
                  });
                }}
              />
            </SectionCard>

            {/* Services and discovery */}
            <SectionCard title="Search words" tick={ticks.services}>
              <TagInput
                label="Kinds of customer"
                hint="Who you work for. We look for these words in each job."
                value={form.sectors}
                onChange={(v) => update({ sectors: v })}
                placeholder="e.g. Schools, Local government, Social housing"
              />
              <TagInput
                label="Work you do"
                hint="We look for these words in each job."
                value={form.services}
                onChange={(v) => update({ services: v })}
                placeholder="e.g. Flat roofing, roof repairs, guttering"
              />
              <TagInput
                label="Other words to look for"
                hint="Anything else a job you want might mention."
                value={form.keywords}
                onChange={(v) => update({ keywords: v })}
                placeholder="e.g. re-roof, single ply, skylight"
              />
              <TagInput
                label="Notice codes (CPV)"
                hint="The 8-digit codes buyers file work under. Picking your trade fills these in."
                value={form.cpv_codes}
                onChange={(v) => update({ cpv_codes: v })}
                placeholder="e.g. 45261000, 45261210"
              />
            </SectionCard>

            <SectionCard title="Type of business">
              <SelectField
                label="Organisation type"
                value={form.organisation_type}
                onChange={(v) => update({ organisation_type: v })}
                options={ORG_TYPES.map((t) => ({ value: t, label: t }))}
                placeholder="Select type…"
              />
              <div style={{ marginTop: 20 }}>
                <ChipToggleGroup
                  label="How you work"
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
            </SectionCard>

            {/* Grant eligibility */}
            <SectionCard
              title="Grants (optional)"
              tick={ticks.grants}
              anchorId="grant-eligibility"
              hint="Skip this unless you also apply for grants. We use it to check which grants you can apply for and how well each one matches you. Your legal form and company number are under More details."
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 16,
                  marginBottom: 20,
                }}
              >
                <TextField
                  label="Charity number"
                  value={form.charity_number}
                  onChange={(v) => update({ charity_number: v })}
                  placeholder="e.g. 1234567"
                />
                <TextField
                  label="Match-funding capacity (£)"
                  type="number"
                  value={form.match_funding_capacity}
                  onChange={(v) => update({ match_funding_capacity: v })}
                  placeholder="e.g. 25000"
                />
              </div>
              <TagInput
                label="Grant themes"
                hint="Funding themes you target. Matched against grant calls."
                value={form.grant_themes}
                onChange={(v) => update({ grant_themes: v })}
                placeholder="e.g. green energy, digital inclusion, youth skills"
              />
              <TagInput
                label="Beneficiaries"
                hint="Who your work benefits — many grants score on this."
                value={form.beneficiaries}
                onChange={(v) => update({ beneficiaries: v })}
                placeholder="e.g. young people, rural communities, SMEs"
              />
            </SectionCard>
          </details>
        )}

        {/* Save */}
        {error && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: "var(--r-sm)",
              background: "var(--danger-tint)",
              color: "var(--danger)",
              fontSize: 15,
              marginBottom: 12,
            }}
          >
            {error}
          </div>
        )}

        {saved && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: "var(--r-sm)",
              background: "var(--success-tint)",
              color: "var(--success)",
              fontSize: 15,
              marginBottom: 12,
            }}
          >
            Saved.
          </div>
        )}

        <div className="save-bar">
          <button type="submit" className="btn primary" disabled={saving}>
            {saving
              ? "Saving…"
              : !inSetup
                ? "Save"
                : step === SETUP_STEPS.length - 1
                  ? "Save and finish"
                  : "Save and continue"}
          </button>
          {inSetup && step > 0 && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => setStep(step - 1)}
            >
              Back
            </button>
          )}
          {inSetup && step > 0 && (
            <span style={{ fontSize: 14, color: "var(--muted)" }}>
              You can leave blank anything you don&apos;t have to hand.
            </span>
          )}
        </div>
      </form>

      {!inSetup && (
        <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 20 }}>
          <Link
            href="/supplier-lists?tab=paperwork#branding"
            style={{ color: "var(--accent)" }}
          >
            Add your logo and colour
          </Link>{" "}
          to go on everything you download, and{" "}
          <Link
            href="/supplier-lists?tab=paperwork#jobs"
            style={{ color: "var(--accent)" }}
          >
            your past jobs with photos
          </Link>{" "}
          to show buyers. Someone else helps with bids?{" "}
          <Link href="/team" style={{ color: "var(--accent)" }}>
            Add them to your team
          </Link>
          .
        </p>
      )}
    </div>
  );
}
