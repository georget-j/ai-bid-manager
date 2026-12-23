"use client";

import Link from "next/link";
import { useState } from "react";

type Status = "waiting" | "on" | "off";

const HEADINGS: Record<Status, string> = {
  waiting: "Turn on your roofing tender emails",
  on: "Your roofing tender emails are on",
  off: "Your roofing tender emails are off",
};

export function EmailAnswer({
  token,
  email,
  regions,
  initial,
}: {
  token: string;
  email: string;
  regions: string[];
  initial: Status;
}) {
  const [status, setStatus] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function answer(on: boolean) {
    setSaving(true);
    setFailed(false);
    const res = await fetch(`/api/email-alerts/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ on }),
    }).catch(() => null);
    if (res?.ok) setStatus(on ? "on" : "off");
    else setFailed(true);
    setSaving(false);
  }

  const where = regions.length > 0 ? regions.join(", ") : "the whole UK";
  return (
    <div>
      <h1
        className="serif"
        style={{ fontSize: 30, lineHeight: 1.2, marginBottom: 12 }}
      >
        {HEADINGS[status]}
      </h1>
      <p
        style={{
          fontSize: 15,
          lineHeight: 1.6,
          color: "var(--ink-2)",
          marginBottom: 24,
          overflowWrap: "anywhere",
        }}
      >
        {status === "off" ? (
          <>We won&apos;t email {email} about new tenders.</>
        ) : (
          <>
            New roofing tenders in {where}, sent to {email}. One email in the
            morning, only on days when there&apos;s something new.
          </>
        )}
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {status === "on" ? (
          <>
            <Link href="/opportunities" className="btn primary lg">
              See open roofing tenders
            </Link>
            <button
              className="btn lg"
              disabled={saving}
              onClick={() => answer(false)}
            >
              Stop these emails
            </button>
          </>
        ) : (
          <button
            className="btn primary lg"
            disabled={saving}
            onClick={() => answer(true)}
          >
            {status === "off" ? "Turn back on" : "Turn on emails"}
          </button>
        )}
      </div>
      {failed && (
        <p role="alert" style={{ marginTop: 14, color: "var(--danger)" }}>
          That didn&apos;t work. Please try again.
        </p>
      )}
    </div>
  );
}
