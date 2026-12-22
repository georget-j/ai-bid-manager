"use client";

// No win, no fee, for one tender. Before signing: the terms and a sign form.
// After signing: record the result and, after a win, each payment and its fee.

import { useCallback, useEffect, useState } from "react";
import {
  canChangeOutcome,
  formatPounds,
  formatRate,
  totalFees,
  winFeeAmount,
  type WinFeeAgreementRow,
  type WinFeeOutcome,
  type WinFeePaymentRow,
} from "@/lib/win-fee";

interface Offer {
  rate_bps: number;
  terms_version: string;
  terms: string[];
  notice_value: number | null;
}

type Result = Exclude<WinFeeOutcome, "pending">;

const RESULTS: { value: Result; label: string }[] = [
  { value: "won", label: "We won" },
  { value: "lost", label: "We didn't win" },
  { value: "withdrawn", label: "We didn't submit" },
];

const FEE_LABEL = {
  due: "Invoice to follow",
  invoiced: "Invoiced",
  paid: "Paid",
};

const fieldLabel: React.CSSProperties = {
  display: "block",
  fontSize: 12.5,
  fontWeight: 600,
  color: "var(--ink)",
  marginBottom: 4,
};
const body: React.CSSProperties = {
  fontSize: 13,
  color: "var(--ink-2)",
  lineHeight: 1.6,
  margin: 0,
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** "£85,000" → 85000. Null when it isn't an amount above zero. */
function parsePounds(text: string): number | null {
  const n = Number(text.replace(/[£,\s]/g, ""));
  return n > 0 && Number.isFinite(n) ? n : null;
}

export function WinFeePanel({
  opportunityId,
  onAgreementChange,
}: {
  opportunityId: string;
  onAgreementChange: (agreed: boolean) => void;
}) {
  const url = `/api/opportunities/${opportunityId}/win-fee`;
  const [offer, setOffer] = useState<Offer | null>(null);
  const [agreement, setAgreement] = useState<WinFeeAgreementRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [accepted, setAccepted] = useState(false);

  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [value, setValue] = useState("");

  const applyAgreement = useCallback(
    (row: WinFeeAgreementRow | null) => {
      setAgreement(row);
      onAgreementChange(row !== null);
    },
    [onAgreementChange],
  );

  useEffect(() => {
    fetch(url)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        setOffer(data.offer ?? null);
        applyAgreement(data.agreement ?? null);
      })
      .catch(() =>
        setError("Couldn't load the terms. Refresh the page to try again."),
      );
  }, [url, applyAgreement]);

  async function send(method: "POST" | "PATCH", payload: unknown) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "That didn't save. Try again.");
        return;
      }
      applyAgreement(data.agreement);
      setEditing(false);
    } catch {
      setError("That didn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const errorLine = error && (
    <p role="alert" style={{ ...body, color: "#dc2626", marginTop: 12 }}>
      {error}
    </p>
  );

  if (!offer) {
    return error ? <div className="card card-pad">{errorLine}</div> : null;
  }

  // ── Not signed yet ──────────────────────────────────────────────────────────
  if (!agreement) {
    return (
      <form
        id="win-fee"
        className="card card-pad"
        onSubmit={(e) => {
          e.preventDefault();
          void send("POST", {
            signatory_name: name,
            signatory_role: role,
            accepted,
            terms_version: offer.terms_version,
          });
        }}
      >
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 6px" }}>
          No win, no fee
        </h2>
        <p style={{ ...body, marginBottom: 14 }}>
          Pay nothing unless you win. If you do, the fee is{" "}
          <strong>{formatRate(offer.rate_bps)}</strong> of each payment you
          receive for the contract.
          {offer.notice_value != null && (
            <>
              {" "}
              The notice puts this tender at {formatPounds(offer.notice_value)},
              so being paid all of it would cost{" "}
              <strong>
                {formatPounds(winFeeAmount(offer.notice_value, offer.rate_bps))}
              </strong>{" "}
              in total.
            </>
          )}
        </p>
        <ol
          style={{
            ...body,
            listStyle: "decimal",
            padding: "12px 16px 12px 34px",
            marginBottom: 16,
            background: "var(--surface-2)",
            border: "1px solid var(--border)",
            borderRadius: "var(--r-sm)",
          }}
        >
          {offer.terms.map((t) => (
            <li key={t} style={{ marginBottom: 6 }}>
              {t}
            </li>
          ))}
        </ol>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <label>
            <span style={fieldLabel}>Your full name</span>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              required
              style={{ width: "100%" }}
            />
          </label>
          <label>
            <span style={fieldLabel}>Your role in the business</span>
            <input
              className="input"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="e.g. Director"
              required
              style={{ width: "100%" }}
            />
          </label>
        </div>
        <label style={{ ...body, display: "flex", gap: 8, marginBottom: 14 }}>
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            required
          />
          I agree to these terms and can sign for the business.
        </label>
        <button className="btn primary" disabled={saving}>
          {saving ? "Saving…" : "Agree and unlock export"}
        </button>
        {errorLine}
      </form>
    );
  }

  // ── Signed ──────────────────────────────────────────────────────────────────
  const { outcome } = agreement;
  const choosing = outcome === "pending" || editing;
  const contractValue = parsePounds(value);

  return (
    <div id="win-fee" className="card card-pad">
      <h2 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 6px" }}>
        {outcome === "pending" ? "Record the result" : "Result"}
      </h2>

      {outcome === "won" && !editing && (
        <p style={{ ...body, marginBottom: 6 }}>
          You won this contract
          {agreement.award_value != null && (
            <>
              , worth <strong>{formatPounds(agreement.award_value)}</strong>
            </>
          )}
          . Add each payment here when the buyer pays you. The fee is{" "}
          {formatRate(agreement.fee_rate_bps)} of what you receive.
        </p>
      )}
      {(outcome === "lost" || outcome === "withdrawn") && !editing && (
        <p style={{ ...body, marginBottom: 6 }}>
          {outcome === "lost"
            ? "You weren't awarded this contract. There is nothing to pay."
            : "You didn't submit this tender. There is nothing to pay."}
        </p>
      )}

      {choosing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!result) return;
            void send(
              "PATCH",
              result === "won"
                ? { outcome: result, award_value: contractValue }
                : { outcome: result },
            );
          }}
        >
          <p style={{ ...body, marginBottom: 12 }}>
            Come back when the buyer tells you their decision.
          </p>
          <div
            role="group"
            aria-label="Result"
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              marginBottom: 14,
            }}
          >
            {RESULTS.map((r) => (
              <button
                key={r.value}
                type="button"
                className="btn"
                aria-pressed={result === r.value}
                onClick={() => setResult(r.value)}
                style={
                  result === r.value
                    ? {
                        borderColor: "var(--accent)",
                        background: "var(--accent-tint)",
                        color: "var(--accent)",
                      }
                    : undefined
                }
              >
                {r.label}
              </button>
            ))}
          </div>
          {result === "won" && (
            <label style={{ display: "block", marginBottom: 14 }}>
              <span style={fieldLabel}>
                Contract value, excluding VAT (£), if you know it
              </span>
              <input
                className="input"
                inputMode="decimal"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="e.g. 85,000"
                style={{ width: 200 }}
              />
            </label>
          )}
          {result && (
            <button
              className="btn primary"
              disabled={
                saving ||
                (result === "won" && value.trim() !== "" && !contractValue)
              }
            >
              {saving ? "Saving…" : "Save result"}
            </button>
          )}
        </form>
      )}

      {!choosing && canChangeOutcome(agreement.payments) && (
        <button
          className="btn ghost"
          onClick={() => {
            setResult(outcome);
            setValue(
              agreement.award_value == null
                ? ""
                : String(agreement.award_value),
            );
            setEditing(true);
          }}
          style={{ fontSize: 12.5 }}
        >
          Correct this
        </button>
      )}
      {errorLine}

      {outcome === "won" && !editing && (
        <Payments
          url={`${url}/payments`}
          rateBps={agreement.fee_rate_bps}
          payments={agreement.payments}
          onChange={(payments) => setAgreement({ ...agreement, payments })}
        />
      )}

      <details style={{ marginTop: 14 }}>
        <summary
          style={{ fontSize: 12, color: "var(--muted)", cursor: "pointer" }}
        >
          Terms agreed by {agreement.signatory_name} ({agreement.signatory_role}
          ) on {formatDate(agreement.accepted_at)}
        </summary>
        <p style={{ ...body, whiteSpace: "pre-line", marginTop: 8 }}>
          {agreement.terms_text}
        </p>
      </details>
    </div>
  );
}

const cell: React.CSSProperties = {
  padding: "8px 12px 8px 0",
  textAlign: "left",
  fontSize: 13,
  color: "var(--ink-2)",
  borderBottom: "1px solid var(--border)",
};

/** Payments received for a won contract, and the fee on each. */
function Payments({
  url,
  rateBps,
  payments,
  onChange,
}: {
  url: string;
  rateBps: number;
  payments: WinFeePaymentRow[];
  onChange: (payments: WinFeePaymentRow[]) => void;
}) {
  const [date, setDate] = useState("");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = parsePounds(text);

  async function save(path: string, init: RequestInit) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(path, init);
      const data = await res.json();
      if (res.ok) return data;
      setError(data.error ?? "That didn't save. Try again.");
    } catch {
      setError("That didn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
    return null;
  }

  async function add() {
    const data = await save(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ received_on: date, amount }),
    });
    if (!data) return;
    onChange([...payments, data.payment]);
    setDate("");
    setText("");
  }

  async function remove(id: string) {
    if (await save(`${url}/${id}`, { method: "DELETE" })) {
      onChange(payments.filter((p) => p.id !== id));
    }
  }

  const newestFirst = [...payments].sort((a, b) =>
    b.received_on.localeCompare(a.received_on),
  );

  return (
    <section style={{ marginTop: 14 }}>
      <h3 style={{ fontSize: 14, fontWeight: 700, margin: "0 0 8px" }}>
        Payments received
      </h3>
      {payments.length > 0 && (
        <div style={{ overflowX: "auto", marginBottom: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={cell}>Date</th>
                <th style={cell}>You received</th>
                <th style={cell}>Fee</th>
                <th style={cell}>Status</th>
                <th style={cell} aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {newestFirst.map((p) => (
                <tr key={p.id}>
                  <td style={cell}>{formatDate(p.received_on)}</td>
                  <td style={cell}>{formatPounds(p.amount)}</td>
                  <td style={cell}>{formatPounds(p.fee_amount)}</td>
                  <td style={cell}>{FEE_LABEL[p.fee_status]}</td>
                  <td style={cell}>
                    {p.fee_status === "due" && (
                      <button
                        className="btn ghost"
                        disabled={saving}
                        aria-label={`Remove the ${formatPounds(p.amount)} payment`}
                        onClick={() => void remove(p.id)}
                        style={{ fontSize: 12.5 }}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ ...body, marginTop: 8 }}>
            Total fees so far:{" "}
            <strong>{formatPounds(totalFees(payments))}</strong>
          </p>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "flex-end",
        }}
      >
        <label>
          <span style={fieldLabel}>Date you were paid</span>
          <input
            className="input"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </label>
        <label>
          <span style={fieldLabel}>Amount, excluding VAT (£)</span>
          <input
            className="input"
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. 12,500"
            required
            style={{ width: 170 }}
          />
        </label>
        <button className="btn primary" disabled={saving || !date || !amount}>
          {saving ? "Saving…" : "Add payment"}
        </button>
        {amount && (
          <span style={{ ...body, paddingBottom: 8 }}>
            Fee: <strong>{formatPounds(winFeeAmount(amount, rateBps))}</strong>
          </span>
        )}
      </form>
      {error && (
        <p role="alert" style={{ ...body, color: "#dc2626", marginTop: 12 }}>
          {error}
        </p>
      )}
    </section>
  );
}
