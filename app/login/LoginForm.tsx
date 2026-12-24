"use client";

import Link from "next/link";
import { useState } from "react";
import {
  FormError,
  PasswordField,
  RecoveryCodeField,
} from "@/components/account/Fields";
import { SaveRecoveryCode } from "@/components/account/SaveRecoveryCode";
import { Logo } from "@/components/Logo";
import { send } from "@/lib/send";

type Mode = "signin" | "signup" | "forgot";

interface Answer {
  needsCode?: boolean;
  recoveryCode?: string | null;
}

const NEW_PASSWORD_HINT = "At least 12 characters. Three random words work well.";

export function LoginForm({
  next,
  isNew,
  invite,
  isGuest,
  forOperator,
}: {
  next: string;
  isNew: boolean;
  invite: string | null;
  /** They are already looking round as a guest. */
  isGuest: boolean;
  /** They were on their way to a page for whoever runs the site. */
  forOperator: boolean;
}) {
  const [mode, setMode] = useState<Mode>(isNew ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toSave, setToSave] = useState<string | null>(null);
  const [emailed, setEmailed] = useState(false);

  // A full page load, so nothing from before signing in is left on screen.
  // Someone signing in with an invitation is asked next whether to move firm.
  const after =
    invite && mode !== "signup"
      ? `/login?invite=${encodeURIComponent(invite)}`
      : next;
  const carryOn = () => window.location.assign(after);

  function change(to: Mode) {
    setMode(to);
    setPassword("");
    setError("");
    setEmailed(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await (mode === "signin"
      ? send<Answer>("/api/auth/login", { email, password })
      : mode === "signup"
        ? send<Answer>("/api/auth/signup", {
            email,
            password,
            invite: invite ?? undefined,
          })
        : send<Answer>("/api/auth/recover", {
            email,
            password,
            recoveryCode: code,
          }));
    if (error !== null) {
      if (data.recoveryCode) setCode(data.recoveryCode);
      setError(error);
      setBusy(false);
    } else if (data.needsCode) {
      window.location.assign(`/login/code?next=${encodeURIComponent(after)}`);
    } else if (data.recoveryCode) {
      setToSave(data.recoveryCode);
    } else {
      carryOn();
    }
  }

  async function startAsGuest() {
    setBusy(true);
    setError("");
    const { error } = await send("/api/auth/guest");
    if (error === null) return carryOn();
    setError(error);
    setBusy(false);
  }

  async function emailLink() {
    setError("");
    const { error } = await send("/api/auth/reset-email", { email });
    if (error === null) setEmailed(true);
    else setError(error);
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <h1>
            <Logo height={26} />
          </h1>
        </div>
        {toSave ? (
          <SaveRecoveryCode code={toSave} onDone={carryOn} />
        ) : (
          <>
            <p className="login-subtitle">
              Council roofing tenders, found and answered.{" "}
              <Link href="/how-it-works">How it works</Link>
            </p>

            {mode === "forgot" ? (
              <div className="login-form">
                <h2 className="login-title">Forgotten your password?</h2>
                <p className="login-note">
                  Use the recovery code you saved when you created your account,
                  and choose a new password.
                </p>
              </div>
            ) : (
              <div className="login-tabs">
                {(["signin", "signup"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => change(m)}
                  >
                    {m === "signin" ? "Sign in" : "Create account"}
                  </button>
                ))}
              </div>
            )}

            {(invite || (mode === "signup" && isGuest)) && mode !== "forgot" && (
              <p className="login-note">
                {invite
                  ? `Use the email address your invitation was sent to.${isGuest ? " What you've done as a guest won't come with you." : ""}`
                  : "Everything you've done as a guest comes with you."}
              </p>
            )}
            {mode === "signin" && isGuest && !invite && (
              <p className="login-note">
                You&apos;re a guest at the moment. Signing in leaves your guest
                work behind. To keep it, create an account.
              </p>
            )}

            <form onSubmit={submit} className="login-form">
              <div className="login-field">
                <label htmlFor="email" className="login-label">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  className="login-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {mode === "forgot" && (
                <RecoveryCodeField value={code} onChange={setCode} />
              )}
              <PasswordField
                key={mode}
                label={mode === "forgot" ? "New password" : "Password"}
                hint={mode === "signin" ? undefined : NEW_PASSWORD_HINT}
                isNew={mode !== "signin"}
                value={password}
                onChange={setPassword}
              />
              <FormError>{error}</FormError>
              <button type="submit" className="btn primary lg" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : mode === "signin"
                    ? "Sign in"
                    : mode === "signup"
                      ? "Create account"
                      : "Change password"}
              </button>
            </form>

            {mode === "forgot" && forOperator && (
              <button type="button" className="login-link" onClick={emailLink}>
                No code? Email me a link
              </button>
            )}
            {emailed && (
              <p className="login-note" role="status">
                If that address runs the site, a link is on its way.
              </p>
            )}
            {mode !== "signup" && (
              <button
                type="button"
                className="login-link"
                onClick={() => change(mode === "forgot" ? "signin" : "forgot")}
              >
                {mode === "forgot" ? "Back to sign in" : "Forgotten password?"}
              </button>
            )}

            {mode !== "forgot" && !isGuest && !invite && !forOperator && (
              <div className="login-guest">
                <button
                  type="button"
                  className="btn lg"
                  disabled={busy}
                  onClick={startAsGuest}
                >
                  Carry on as a guest
                </button>
                <p className="login-hint">
                  Look for jobs and start a bid without an account. Your work
                  stays in this browser until you create one.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
