"use client";

import { useState } from "react";
import { SelectField, TextField } from "@/app/profile/fields";
import type { SafetyBody } from "@/lib/safety-body";
import type { SupplierPack } from "@/lib/supplier-pack/types";
import { Section } from "./ui";

export function SafetyRecord({
  pack,
  safetyBody,
  onSave,
}: {
  pack: SupplierPack;
  safetyBody: SafetyBody;
  onSave: (fields: Partial<SupplierPack>) => Promise<boolean>;
}) {
  const [accidents, setAccidents] = useState(
    pack.reportable_accidents?.toString() ?? "",
  );
  return (
    <Section
      id="safety-record"
      title="Safety record"
      hint="A past accident doesn’t rule you out. Buyers want an honest answer and what you changed."
    >
      <div
        style={{ display: "grid", gap: 16 }}
        onBlur={() => {
          const count = /^\d{1,3}$/.test(accidents.trim())
            ? Number(accidents)
            : null;
          if (count !== pack.reportable_accidents) {
            void onSave({ reportable_accidents: count });
          }
        }}
      >
        <TextField
          label={`Accidents you had to report to ${safetyBody} in the last three years`}
          type="number"
          value={accidents}
          onChange={setAccidents}
          placeholder="0 if none"
          style={{ maxWidth: 420 }}
        />
        <SelectField
          label="Any health and safety notices or prosecutions in the last five years?"
          value={
            pack.enforcement_action == null
              ? ""
              : pack.enforcement_action
                ? "yes"
                : "no"
          }
          onChange={(v) =>
            void onSave({ enforcement_action: v ? v === "yes" : null })
          }
          options={[
            { value: "no", label: "No" },
            { value: "yes", label: "Yes" },
          ]}
          style={{ maxWidth: 420 }}
        />
      </div>
    </Section>
  );
}
