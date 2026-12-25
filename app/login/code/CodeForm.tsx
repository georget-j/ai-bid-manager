"use client";

import { useState } from "react";
import {
  FormError,
  PhoneCodeField,
  RecoveryCodeField,
} from "@/components/account/Fields";
import { SaveRecoveryCode } from "@/components/account/SaveRecoveryCode";
import { Logo } from "@/components/Logo";
import { PRODUCT_NAME } from "@/lib/product";
import { send } from "@/lib/send";
import { dropAllUnsaved } from "@/lib/unsaved-answers";

export function CodeForm({ next }: { next: string }) {
  const [lost, setLost] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toSave, setToSave] = useState<string | null>(null);
  const carryOn = () => window.location.assign(next);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await send<{ recoveryCode?: string }>(
      "/api/auth/code",
      lost ? { recoveryCode: code } : { code },
    );
    if (error !== null) {
      setError(error);
      setBusy(false);
    } else if (data.recoveryCode) {
      setToSave(data.recoveryCode);
    } else {
      carryOn();
    }
  }

  async function startAgain() {
    await send("/api/auth/logout");
    dropAllUnsaved();
    window.location.assign("/login");
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <Logo height={26} />
        </div>
        {toSave ? (
          <>
            <p className="login-note" role="status">
              You&apos;re in. Phone codes are now off. Turn them on again from
              your account once you have your new phone.
            </p>
            <SaveRecoveryCode code={toSave} onDone={carryOn} />
          </>
        ) : (
          <>
            <form onSubmit={submit} className="login-form">
              <h1 className="login-title">
                {lost
                  ? "Use your recovery code"
                  : "Enter the code on your phone"}
              </h1>
              <p className="login-note">
                {lost
                  ? "This lets you in without your phone, and turns phone codes off."
                  : `Open the app you set up for codes, and type the 6 numbers for ${PRODUCT_NAME}.`}
              </p>
              {lost ? (
                <RecoveryCodeField value={code} onChange={setCode} />
              ) : (
                <PhoneCodeField value={code} onChange={setCode} />
              )}
              <FormError>{error}</FormError>
              <button type="submit" className="btn primary lg" disabled={busy}>
                {busy ? "Please wait…" : "Carry on"}
              </button>
            </form>
            <button
              type="button"
              className="login-link"
              onClick={() => {
                setLost(!lost);
                setCode("");
                setError("");
              }}
            >
              {lost ? "Use my phone instead" : "I don't have my phone"}
            </button>
            <button type="button" className="login-link" onClick={startAgain}>
              Sign in as someone else
            </button>
          </>
        )}
      </div>
    </div>
  );
}
