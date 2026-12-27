"use client";

import { useState } from "react";
import { FormError, PasswordField } from "@/components/account/Fields";
import { Logo } from "@/components/Logo";
import { send } from "@/lib/send";

/** Where an emailed link leads, to choose a password without the old one. */
export default function UpdatePasswordPage() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await send("/api/auth/update-password", { password });
    if (error === null) return window.location.assign("/account");
    setError(error);
    setBusy(false);
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <Logo height={26} />
        </div>
        <form onSubmit={submit} className="login-form">
          <h1 className="login-title">Choose a new password</h1>
          <PasswordField
            label="New password"
            hint="At least 12 characters. Three random words work well."
            isNew
            value={password}
            onChange={setPassword}
          />
          <FormError>{error}</FormError>
          <button type="submit" className="btn primary lg" disabled={busy}>
            {busy ? "Please wait…" : "Save password"}
          </button>
        </form>
      </div>
    </div>
  );
}
