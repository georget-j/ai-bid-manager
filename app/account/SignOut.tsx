"use client";

import { send } from "@/lib/send";
import { dropAllUnsaved } from "@/lib/unsaved-answers";

export function SignOut({
  label,
  everywhere = false,
}: {
  label: string;
  everywhere?: boolean;
}) {
  async function leave() {
    await send("/api/auth/logout", { everywhere });
    dropAllUnsaved();
    window.location.assign("/login");
  }
  return (
    <button type="button" className="btn" onClick={leave}>
      {label}
    </button>
  );
}
