"use client";

import { hintStyle, labelStyle } from "@/app/profile/fields";

/** One question with a few answers to tap. */
export function Choices<T extends string | number>({
  label,
  hint,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T | "";
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} style={{ marginBottom: 20 }}>
      <span style={{ ...labelStyle, marginBottom: hint ? 4 : 6 }}>{label}</span>
      {hint && <span style={{ ...hintStyle, display: "block" }}>{hint}</span>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {options.map((option) => {
          const on = value === option.value;
          return (
            <label key={option.value} className={on ? "choice on" : "choice"}>
              <input
                type="radio"
                name={name}
                checked={on}
                onChange={() => onChange(option.value)}
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}
