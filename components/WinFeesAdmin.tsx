"use client";

import { useEffect, useState } from "react";
import {
  formatPounds,
  totalFees,
  type WinFeeAgreementRow,
  type WinFeePaymentRow,
  type WinFeeStatus,
} from "@/lib/win-fee";

const OUTCOME_LABEL = {
  pending: "Awaiting result",
  won: "Won",
  lost: "Not won",
  withdrawn: "Not submitted",
};

const STATUS_OPTIONS: { value: WinFeeStatus; label: string }[] = [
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

const heading: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 700,
  margin: "18px 0 8px",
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

  async function setFeeStatus(id: string, fee_status: string) {
    setError(null);
    const res = await fetch(`/api/admin/win-fees/payments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fee_status }),
    }).catch(() => null);
    if (!res?.ok) {
      setError("That didn't save. Try again.");
      return;
    }
    const { payment } = (await res.json()) as { payment: WinFeePaymentRow };
    setRows((prev) =>
      (prev ?? []).map((r) => ({
        ...r,
        payments: r.payments.map((p) => (p.id === id ? payment : p)),
      })),
    );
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

  const payments = rows
    .flatMap((agreement) =>
      agreement.payments.map((payment) => ({ agreement, payment })),
    )
    .sort((a, b) => b.payment.received_on.localeCompare(a.payment.received_on));
  const total = (status: WinFeeStatus) =>
    totalFees(
      payments.map((p) => p.payment),
      status,
    );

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
      <h3 style={heading}>Fees on payments received</h3>
      {payments.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--muted)" }}>
          None yet. A fee appears here when a winner records a payment.
        </p>
      ) : (
        <Table columns={["Paid on", "Business", "Received", "Fee", "Status"]}>
          {payments.map(({ agreement: a, payment: p }) => (
            <tr key={p.id}>
              <td style={cell}>
                {new Date(p.received_on).toLocaleDateString("en-GB")}
              </td>
              <td style={cell}>
                {a.signatory_name}, {a.accepted_email}
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {a.opportunity_title}
                </div>
              </td>
              <td style={cell}>{formatPounds(p.amount)}</td>
              <td style={cell}>{formatPounds(p.fee_amount)}</td>
              <td style={cell}>
                <select
                  className="input"
                  aria-label={`Status of the ${formatPounds(p.fee_amount)} fee for ${a.opportunity_title}`}
                  value={p.fee_status}
                  onChange={(e) => void setFeeStatus(p.id, e.target.value)}
                >
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <h3 style={heading}>Agreements</h3>
      <Table
        columns={["Tender", "Agreed by", "Result", "Contract value", "Fees"]}
      >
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
              {r.outcome === "won" ? formatPounds(totalFees(r.payments)) : ""}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function Table({
  columns,
  children,
}: {
  columns: string[];
  children: React.ReactNode;
}) {
  return (
    <div className="card" style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} style={{ ...cell, color: "var(--muted)" }}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
