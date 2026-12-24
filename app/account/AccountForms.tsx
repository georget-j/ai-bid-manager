"use client";

import { useState } from "react";
import {
  FormError,
  PasswordField,
  PhoneCodeField,
} from "@/components/account/Fields";
import { SaveRecoveryCode } from "@/components/account/SaveRecoveryCode";
import { CopyValue } from "@/components/CopyValue";
import { PRODUCT_NAME } from "@/lib/product";
import { send } from "@/lib/send";

type Open = "phone" | "recovery" | "password" | null;

interface Setup {
  factorId: string;
  qr: string;
  secret: string;
  uri: string;
}

export function AccountForms({
  phoneOn,
  mustHavePhone,
  setup,
  next,
  codeMade,
}: {
  phoneOn: boolean;
  /** Whoever runs the site can't turn phone codes off. */
  mustHavePhone: boolean;
  /** They were sent here to turn phone codes on before going any further. */
  setup: boolean;
  next: string | null;
  codeMade: string | null;
}) {
  const [open, setOpen] = useState<Open>(setup ? "phone" : null);
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState<Setup | null>(null);
  const [onPhone, setOnPhone] = useState(false);
  const [toSave, setToSave] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const finish = () => window.location.assign(next ?? "/account");

  function show(part: Open) {
    setOpen(part);
    setPassword("");
    setNewPassword("");
    setPhone(null);
    setError("");
  }

  /** Runs one form. Returns what came back, or null after showing the problem. */
  async function run<T>(
    e: React.FormEvent,
    ...request: Parameters<typeof send>
  ): Promise<T | null> {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await send<T>(...request);
    setBusy(false);
    if (error === null) return data;
    setError(error);
    return null;
  }

  async function startPhone(e: React.FormEvent) {
    const data = await run<Setup>(e, "/api/account/phone-code", { password });
    if (!data) return;
    setOnPhone(window.matchMedia("(pointer: coarse)").matches);
    setPhone(data);
  }

  async function confirmPhone(e: React.FormEvent) {
    const data = await run<{ recoveryCode: string | null }>(
      e,
      "/api/account/phone-code",
      { factorId: phone!.factorId, code },
      "PUT",
    );
    if (data?.recoveryCode) setToSave(data.recoveryCode);
    else if (data) finish();
  }

  async function stopPhone(e: React.FormEvent) {
    const body = { password };
    if (await run(e, "/api/account/phone-code", body, "DELETE")) finish();
  }

  async function makeCode(e: React.FormEvent) {
    const data = await run<{ recoveryCode: string }>(
      e,
      "/api/account/recovery-code",
      { password },
    );
    if (data) setToSave(data.recoveryCode);
  }

  async function changePassword(e: React.FormEvent) {
    const data = await run<{ needsCode?: boolean; signInAgain?: boolean }>(
      e,
      "/api/account/password",
      { password, newPassword },
    );
    if (!data) return;
    window.location.assign(
      data.signInAgain
        ? "/login?next=/account"
        : data.needsCode
          ? "/login/code?next=/account"
          : "/account",
    );
  }

  if (toSave) {
    return (
      <div className="card card-pad account-part">
        <SaveRecoveryCode code={toSave} onDone={finish} />
      </div>
    );
  }

  const cancel = (
    <button type="button" className="btn ghost" onClick={() => show(null)}>
      Cancel
    </button>
  );
  const askPassword = (
    <PasswordField
      label="Your password"
      value={password}
      onChange={setPassword}
    />
  );

  return (
    <>
      <div className="card card-pad account-part">
        <h2>Phone codes {phoneOn && <span className="account-on">On</span>}</h2>
        {setup && (
          <p role="status">
            Pages for running the site hold customers&apos; names and phone
            numbers, so turn on phone codes to open them.
          </p>
        )}
        <p>
          {phoneOn
            ? "Signing in takes your password and a code from your phone."
            : "Ask for a code from your phone as well as your password, so a stolen password isn't enough to get in."}
        </p>
        {phone ? (
          <form onSubmit={confirmPhone} className="login-form">
            <h3>1. Add {PRODUCT_NAME} to a codes app</h3>
            <p>
              On an iPhone, Passwords does this. On Android, get Google
              Authenticator first.
            </p>
            {onPhone && (
              <a href={phone.uri} className="btn">
                Add it on this phone
              </a>
            )}
            <details className="account-qr" open={!onPhone}>
              <summary>
                {onPhone
                  ? "Use a different phone, or type it in"
                  : "Scan this with your phone"}
              </summary>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={phone.qr} alt="Square code to scan" width={180} />
              <CopyValue label="Or type this key" value={phone.secret} />
            </details>
            <h3>2. Type the 6 numbers it shows</h3>
            <PhoneCodeField value={code} onChange={setCode} />
            <FormError>{error}</FormError>
            <div className="account-buttons">
              <button type="submit" className="btn primary" disabled={busy}>
                Turn on phone codes
              </button>
              {!setup && cancel}
            </div>
          </form>
        ) : open === "phone" ? (
          <form
            onSubmit={phoneOn ? stopPhone : startPhone}
            className="login-form"
          >
            {askPassword}
            <FormError>{error}</FormError>
            <div className="account-buttons">
              <button type="submit" className="btn primary" disabled={busy}>
                {phoneOn ? "Turn off phone codes" : "Next"}
              </button>
              {!setup && cancel}
            </div>
          </form>
        ) : phoneOn && mustHavePhone ? null : (
          <button type="button" className="btn" onClick={() => show("phone")}>
            {phoneOn ? "Turn off" : "Turn on phone codes"}
          </button>
        )}
      </div>

      <div className="card card-pad account-part">
        <h2>Recovery code</h2>
        <p>
          {codeMade
            ? `Gets you back in if you forget your password or lose your phone. You made yours on ${codeMade}.`
            : "You don't have one. Make one now, or you can't get back in if you forget your password or lose your phone."}
        </p>
        {open === "recovery" ? (
          <form onSubmit={makeCode} className="login-form">
            {askPassword}
            <FormError>{error}</FormError>
            <div className="account-buttons">
              <button type="submit" className="btn primary" disabled={busy}>
                Make a new code
              </button>
              {cancel}
            </div>
          </form>
        ) : (
          <button
            type="button"
            className="btn"
            onClick={() => show("recovery")}
          >
            {codeMade ? "Lost it? Make a new one" : "Make a recovery code"}
          </button>
        )}
      </div>

      <div className="card card-pad account-part">
        <h2>Password</h2>
        {open === "password" ? (
          <form onSubmit={changePassword} className="login-form">
            {askPassword}
            <PasswordField
              label="New password"
              hint="At least 12 characters. Three random words work well."
              isNew
              value={newPassword}
              onChange={setNewPassword}
            />
            <FormError>{error}</FormError>
            <div className="account-buttons">
              <button type="submit" className="btn primary" disabled={busy}>
                Change password
              </button>
              {cancel}
            </div>
          </form>
        ) : (
          <>
            <p>Changing it signs you out on every other device.</p>
            <button
              type="button"
              className="btn"
              onClick={() => show("password")}
            >
              Change password
            </button>
          </>
        )}
      </div>
    </>
  );
}
