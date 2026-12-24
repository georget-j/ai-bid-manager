"use client";

import { CopyValue } from "@/components/CopyValue";

/** Shows a new recovery code, the only time it can be seen. */
export function SaveRecoveryCode({
  code,
  onDone,
}: {
  code: string;
  onDone: () => void;
}) {
  return (
    <div className="login-form">
      <h2 className="login-title">Save your recovery code</h2>
      <p className="login-note">
        If you forget your password or lose your phone, this code gets you back
        in. Without it, we can&apos;t. We only show it once.
      </p>
      <CopyValue label="Recovery code" value={code} />
      <p className="login-note">
        Write it down, take a screenshot, or keep it with your passwords.
        Don&apos;t give it to anyone, including us.
      </p>
      <button type="button" className="btn primary lg" onClick={onDone}>
        I&apos;ve saved it
      </button>
    </div>
  );
}
