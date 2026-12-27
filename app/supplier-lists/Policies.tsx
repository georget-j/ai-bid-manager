"use client";

import { useState } from "react";
import Link from "next/link";
import { TextField } from "@/app/profile/fields";
import { billingPath } from "@/lib/price";
import { nameSafetyBody, type SafetyBody } from "@/lib/safety-body";
import {
  missingPractices,
  POLICIES,
  practicesOf,
  type PolicyTemplate,
} from "@/lib/supplier-pack/policies";
import type { SupplierPack } from "@/lib/supplier-pack/types";
import { PAPERWORK_PATH } from "./paths";
import { Section, Tick } from "./ui";

export function Policies({
  pack,
  safetyBody,
  onSave,
  hasName,
  saving,
  locked,
}: {
  pack: SupplierPack;
  safetyBody: SafetyBody;
  onSave: (fields: Partial<SupplierPack>) => Promise<boolean>;
  hasName: boolean;
  saving: boolean;
  locked: boolean;
}) {
  const [person, setPerson] = useState(pack.responsible_person ?? "");
  const [role, setRole] = useState(pack.responsible_role ?? "");
  const canDownload =
    hasName && Boolean(pack.responsible_person && pack.responsible_role);

  return (
    <Section
      id="policies"
      title="Written policies"
      hint="Tick what you really do. We turn the ticks into a policy for you to read and sign. If you don’t do something yet, leave it blank until you do."
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 14,
          marginBottom: 16,
        }}
        onBlur={() => {
          const next = {
            responsible_person: person.trim() || null,
            responsible_role: role.trim() || null,
          };
          if (
            next.responsible_person !== pack.responsible_person ||
            next.responsible_role !== pack.responsible_role
          ) {
            void onSave(next);
          }
        }}
      >
        <TextField
          label="Who is responsible for these?"
          value={person}
          onChange={setPerson}
          placeholder="Usually the owner"
        />
        <TextField
          label="Their job title"
          value={role}
          onChange={setRole}
          placeholder="e.g. Director"
        />
      </div>
      {POLICIES.map((policy) => (
        <Policy
          key={policy.id}
          policy={policy}
          pack={pack}
          safetyBody={safetyBody}
          onSave={onSave}
          canDownload={canDownload}
          saving={saving}
          locked={locked}
        />
      ))}
    </Section>
  );
}

function Policy({
  policy,
  pack,
  safetyBody,
  onSave,
  canDownload,
  saving,
  locked,
}: {
  policy: PolicyTemplate;
  pack: SupplierPack;
  safetyBody: SafetyBody;
  onSave: (fields: Partial<SupplierPack>) => Promise<boolean>;
  canDownload: boolean;
  saving: boolean;
  locked: boolean;
}) {
  const own = pack.own_policies.includes(policy.id);
  const all = practicesOf(policy);
  const ticked = all.filter((p) => pack.practices.includes(p.id)).length;
  const missing = missingPractices(policy, pack.practices);
  const status = own
    ? "Using your own"
    : ticked === 0
      ? "Not started"
      : missing.length === 0
        ? "✓ Ready to sign"
        : `${ticked} of ${all.length} ticked`;

  return (
    <details style={{ borderTop: "1px solid var(--border)" }}>
      <summary
        style={{
          cursor: "pointer",
          padding: "12px 0",
          fontSize: 14.5,
          fontWeight: 500,
        }}
      >
        {policy.title}
        <span
          style={{
            display: "block",
            paddingLeft: 16,
            fontSize: 13,
            fontWeight: 400,
            color:
              own || (ticked > 0 && missing.length === 0)
                ? "var(--success)"
                : "var(--muted)",
          }}
        >
          {status}
        </span>
      </summary>
      <div style={{ paddingBottom: 18 }}>
        <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 6px" }}>
          {policy.why}
        </p>
        <Tick
          checked={own}
          onChange={(on) =>
            void onSave({
              own_policies: on
                ? [...pack.own_policies, policy.id]
                : pack.own_policies.filter((id) => id !== policy.id),
            })
          }
          label="I already have this one and I’ll send my own"
        />
        {!own && (
          <>
            {policy.groups.map((group) => (
              <fieldset
                key={group.heading}
                style={{ border: 0, padding: 0, margin: "12px 0 0" }}
              >
                <legend style={{ fontSize: 13, fontWeight: 600 }}>
                  {group.heading}
                </legend>
                {group.practices.map((practice) => (
                  <Tick
                    key={practice.id}
                    checked={pack.practices.includes(practice.id)}
                    onChange={(on) =>
                      void onSave({
                        practices: on
                          ? [...pack.practices, practice.id]
                          : pack.practices.filter((id) => id !== practice.id),
                      })
                    }
                    label={nameSafetyBody(practice.text, safetyBody)}
                  />
                ))}
              </fieldset>
            ))}
            {ticked > 0 && missing.length > 0 && (
              <p
                style={{
                  fontSize: 13,
                  color: "var(--ink-2)",
                  background: "var(--warn-tint)",
                  borderRadius: "var(--r-sm)",
                  padding: "8px 12px",
                  margin: "10px 0 0",
                }}
              >
                Buyers usually expect {missing.length} more of these. You can
                still send it, but they may ask about: “
                {nameSafetyBody(missing[0].text, safetyBody)}”
              </p>
            )}
            {ticked > 0 && (
              <div style={{ marginTop: 14 }}>
                {canDownload && locked ? (
                  <Link className="btn" href={billingPath(PAPERWORK_PATH)}>
                    Start your plan to download this policy
                  </Link>
                ) : canDownload ? (
                  <a
                    className="btn"
                    href={
                      saving
                        ? undefined
                        : `/api/supplier-pack/export?policy=${policy.id}`
                    }
                    aria-disabled={saving}
                    download
                  >
                    {saving ? "Saving…" : "Download this policy"}
                  </a>
                ) : (
                  <span style={{ fontSize: 13, color: "var(--muted)" }}>
                    To download it, add who is responsible and your business
                    name.
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </details>
  );
}
