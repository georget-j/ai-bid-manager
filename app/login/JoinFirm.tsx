"use client";

import Link from "next/link";
import { useState } from "react";
import { FormError } from "@/components/account/Fields";
import { Logo } from "@/components/Logo";
import { send } from "@/lib/send";

/** For someone signed in who opens an invitation to a colleague's firm. */
export function JoinFirm({
  invite,
  email,
  firm,
  problem,
}: {
  invite: string;
  email: string;
  /** Null if the invitation has run out or isn't for this account. */
  firm: string | null;
  /** Why they can't leave the firm they are in. */
  problem: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function join() {
    setBusy(true);
    setError("");
    const { error } = await send("/api/team/join", { invite });
    if (error === null) return window.location.assign("/");
    setError(error);
    setBusy(false);
  }

  async function switchAccount() {
    await send("/api/auth/logout");
    window.location.assign(`/login?invite=${encodeURIComponent(invite)}`);
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <Logo height={26} />
        </div>
        <div className="login-form">
          <h1 className="login-title">
            {firm ? `Join ${firm}?` : "This invitation doesn't work here"}
          </h1>
          <p className="login-note">
            {!firm
              ? `It has run out, or was sent to a different email address. You're signed in as ${email}.`
              : (problem ??
                "You can only be in one firm at a time. If you join, you'll lose the bids, documents and details in the firm you're in now.")}
          </p>
          <FormError>{error}</FormError>
          {firm && !problem && (
            <button
              type="button"
              className="btn primary lg"
              disabled={busy}
              onClick={join}
            >
              {busy ? "Please wait…" : "Leave my firm and join"}
            </button>
          )}
          <Link href="/" className="btn lg">
            {firm ? "Stay where I am" : "Go to Home"}
          </Link>
        </div>
        {!firm && (
          <button type="button" className="login-link" onClick={switchAccount}>
            Use a different account
          </button>
        )}
      </div>
    </div>
  );
}
