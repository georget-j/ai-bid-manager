"use client";

import { useId, useState } from "react";

/** A password box with a button to see what was typed. */
export function PasswordField({
  label,
  hint,
  value,
  onChange,
  isNew = false,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  /** A password being chosen, so the phone offers to make and save one. */
  isNew?: boolean;
}) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="login-field">
      <label htmlFor={id} className="login-label">
        {label}
      </label>
      <div className="password-box">
        <input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete={isNew ? "new-password" : "current-password"}
          autoCapitalize="none"
          spellCheck={false}
          required
          className="login-input"
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? "Hide password" : "Show password"}
        >
          {shown ? "Hide" : "Show"}
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="login-hint">
          {hint}
        </p>
      )}
    </div>
  );
}

/** The 6 numbers from an authenticator app. */
export function PhoneCodeField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="login-field">
      <label htmlFor={id} className="login-label">
        6-number code
      </label>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        required
        className="login-input login-code"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function RecoveryCodeField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="login-field">
      <label htmlFor={id} className="login-label">
        Recovery code
      </label>
      <input
        id={id}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
        placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
        className="login-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function FormError({ children }: { children: string }) {
  return children ? (
    <p className="login-error" role="alert">
      {children}
    </p>
  ) : null;
}
