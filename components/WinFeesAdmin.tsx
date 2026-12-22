"use client";

import { useEffect, useState } from "react";
import {
  formatPounds,
  type WinFeeAgreementRow,
  type WinFeePaymentStatus,
} from "@/lib/win-fee";

const OUTCOME_LABEL = {
  pending: "Awaiting result",
  won: "Won",
  lost: "Not won",
  withdrawn: "Not submitted",
};

const PAYMENT_OPTIONS: { value: WinFeePaymentStatus; label: string }[] = [
  { value: "due", label: "To invoice" },
  { value: "invoiced", label: "Invoiced" },
  { value: "paid", label: "Paid" },
];

const cell: React.CSSProperties = {
  padding: "10px 12px",
  textAlign: "left",
  fontSize: 13,
  borderBottom: "1px solid var(--border)",
  verticalAlign: "top",
};

/** Every no-win-no-fee agreement, and which fees still need collecting. */
export function WinFeesAdmin() {
  const [enabled, setEnabled] = useState(true);
  const [rows, setRows] = useState<WinFeeAgreementRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/win-fees")
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        setEnabled(data.enabled);
        setRows(data.agreements);
      })
      .catch(() => setError("Couldn't load win fees. Refresh to try again."));
  }, []);

  async function setPayment(id: string, payment_status: string) {
    setError(null);
    const res = await fetch(`/api/admin/win-fees/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payment_status }),
    }).catch(() => null);
    if (!res?.ok) {
      setError("That didn't save. Try again.");
      return;
    }
    const { agreement } = (await res.json()) as {
      agreement: WinFeeAgreementRow;
    };
    setRows((prev) => (prev ?? []).map((r) => (r.id === id ? agreement : r)));
  }

  if (error && !rows) return <p style={{ color: "#dc2626" }}>{error}</p>;
  if (!rows) return <p style={{ color: "var(--muted)" }}>Loading…</p>;
  if (!enabled) {
    return (
      <p style={{ fontSize: 13, color: "var(--muted)" }}>
        Win fees are switched off. Set WIN_FEE_ENABLED=true to use them.
      </p>
    );
  }
  if (rows.length === 0) {
    return (
      <p style={{ fontSize: 13, color: "var(--muted)" }}>
        No agreements yet. They appear here when a business agrees to the terms.
      </p>
    );
  }

  const total = (status: WinFeePaymentStatus) =>
    rows
      .filter((r) => r.payment_status === status)
      .reduce((sum, r) => sum + Number(r.fee_amount), 0);

  return (
    <>
      <p style={{ fontSize: 13, color: "var(--ink-2)", marginBottom: 12 }}>
        To invoice <strong>{formatPounds(total("due"))}</strong> · Invoiced{" "}
        <strong>{formatPounds(total("invoiced"))}</strong> · Paid{" "}
        <strong>{formatPounds(total("paid"))}</strong>
      </p>
      {error && (
        <p role="alert" style={{ fontSize: 13, color: "#dc2626" }}>
          {error}
        </p>
      )}
      <div className="card" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {["Tender", "Agreed by", "Result", "Value", "Fee", "Payment"].map(
                (h) => (
                  <th key={h} style={{ ...cell, color: "var(--muted)" }}>
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={cell}>
                  {r.opportunity_title}
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    {r.buyer_name}
                  </div>
                </td>
                <td style={cell}>
                  {r.signatory_name}
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    {r.accepted_email}
                  </div>
                </td>
                <td style={cell}>{OUTCOME_LABEL[r.outcome]}</td>
                <td style={cell}>
                  {r.award_value == null ? "" : formatPounds(r.award_value)}
                </td>
                <td style={cell}>
                  {r.fee_amount == null ? "" : formatPounds(r.fee_amount)}
                </td>
                <td style={cell}>
                  {r.outcome === "won" && (
                    <select
                      className="input"
                      aria-label={`Payment for ${r.opportunity_title}`}
                      value={r.payment_status}
                      onChange={(e) => void setPayment(r.id, e.target.value)}
                    >
                      {PAYMENT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
