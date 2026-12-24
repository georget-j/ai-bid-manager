"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TextField } from "@/app/profile/fields";

export function Decide({ id }: { id: string }) {
  const router = useRouter();
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(body: { decision: string; reason?: string }) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/posted-jobs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (res?.ok) router.refresh();
    else {
      const data = (await res?.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(data?.error ?? "That didn't save. Try again.");
    }
    setBusy(false);
  }

  return (
    <div style={{ marginTop: 16 }}>
      {refusing && (
        <TextField
          label="Why? The customer sees this."
          value={reason}
          onChange={setReason}
          placeholder="e.g. We couldn't reach you on the number you gave."
          style={{ marginBottom: 12 }}
        />
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {!refusing && (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => send({ decision: "approve" })}
          >
            It&apos;s real, show it to roofers
          </button>
        )}
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            refusing ? send({ decision: "refuse", reason }) : setRefusing(true)
          }
        >
          Turn it down
        </button>
        {refusing && (
          <button className="btn ghost" onClick={() => setRefusing(false)}>
            Go back
          </button>
        )}
      </div>
      {error && (
        <p role="alert" style={{ color: "var(--danger)", marginBottom: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}
