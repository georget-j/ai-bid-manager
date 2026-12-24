import type { ReactNode } from "react";

export function Section({
  id,
  title,
  aside,
  hint,
  children,
}: {
  id?: string;
  title: string;
  aside?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="card card-pad"
      style={{ marginBottom: 20, scrollMarginTop: 72 }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: 12,
          marginBottom: hint ? 4 : 12,
        }}
      >
        <h2 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>{title}</h2>
        {aside && (
          <span style={{ fontSize: 13, color: "var(--muted)" }}>{aside}</span>
        )}
      </div>
      {hint && (
        <p
          style={{
            fontSize: 13,
            color: "var(--muted)",
            lineHeight: 1.5,
            margin: "0 0 14px",
          }}
        >
          {hint}
        </p>
      )}
      {children}
    </section>
  );
}

export function Tick({
  checked,
  onChange,
  label,
  note,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  note?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label
      style={{
        display: "flex",
        gap: 12,
        padding: "8px 0",
        cursor: "pointer",
        fontSize: 14,
        lineHeight: 1.5,
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        style={{
          width: 18,
          height: 18,
          marginTop: 2,
          flexShrink: 0,
          accentColor: "var(--accent)",
        }}
      />
      <span>
        {label}
        {note && (
          <span
            style={{ display: "block", fontSize: 13, color: "var(--muted)" }}
          >
            {note}
          </span>
        )}
      </span>
    </label>
  );
}
