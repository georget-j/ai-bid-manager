// No win, no fee: a business pays nothing to find, draft or submit a tender,
// and if it wins pays a percentage of each payment it receives.
//
// The flow: agree the terms for one tender → export and submit the response →
// record the outcome → after a win, record each payment from the buyer. Every
// payment creates its own fee, which the operator invoices.
// Each agreement keeps the rate and wording that were agreed, so changing them
// here only affects agreements made afterwards.

/** 3%, in basis points (hundredths of a percent). */
export const WIN_FEE_RATE_BPS = 300;

/** Change this whenever winFeeTerms() changes, so records show what was agreed. */
export const WIN_FEE_TERMS_VERSION = "2026-12-draft-2";

/** Off unless switched on, so the wording can be legally checked before use. */
export function isWinFeeEnabled(): boolean {
  return process.env.WIN_FEE_ENABLED === "true";
}

export type WinFeeOutcome = "pending" | "won" | "lost" | "withdrawn";
export type WinFeeStatus = "due" | "invoiced" | "paid";

/** A win_fee_payments row: one payment from the buyer, and the fee on it. */
export interface WinFeePaymentRow {
  id: string;
  agreement_id: string;
  received_on: string;
  amount: number | string;
  /** Calculated by the database from amount and the agreed rate. */
  fee_amount: number | string;
  fee_status: WinFeeStatus;
  created_at: string;
}

/**
 * A win_fee_agreements row with its payments. Postgres numerics can arrive as
 * strings.
 */
export interface WinFeeAgreementRow {
  id: string;
  org_id: string;
  opportunity_id: string | null;
  opportunity_title: string;
  buyer_name: string | null;
  notice_value: number | string | null;
  fee_rate_bps: number;
  terms_version: string;
  terms_text: string;
  signatory_name: string;
  signatory_role: string;
  accepted_email: string;
  accepted_at: string;
  outcome: WinFeeOutcome;
  outcome_at: string | null;
  /** What the contract is worth, if known. The fee doesn't depend on it. */
  award_value: number | string | null;
  payments: WinFeePaymentRow[];
}

/** Selects an agreement together with its payments. */
export const WIN_FEE_SELECT = "*, payments:win_fee_payments(*)";

/** Fee in pounds, rounded to the penny. Mirrors the fee_amount column. */
export function winFeeAmount(
  amount: number,
  rateBps: number = WIN_FEE_RATE_BPS,
): number {
  const pence = Math.round(amount * 100);
  return Math.round((pence * rateBps) / 10_000) / 100;
}

export function formatRate(rateBps: number): string {
  return `${rateBps / 100}%`;
}

export function formatPounds(amount: number | string): string {
  const n = Number(amount);
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
  }).format(n);
}

/** The wording a business agrees to, one clause per entry. */
export function winFeeTerms(input: {
  title: string;
  buyerName: string | null;
  rateBps?: number;
}): string[] {
  const rate = formatRate(input.rateBps ?? WIN_FEE_RATE_BPS);
  const buyer = input.buyerName ? ` from ${input.buyerName}` : "";
  return [
    `This agreement covers one tender: "${input.title}"${buyer}.`,
    `You pay nothing to prepare or submit your response. If you are not awarded the contract, you owe nothing.`,
    `If you are awarded the contract, you pay a fee of ${rate} of each payment you receive for it, excluding VAT, whatever the amount.`,
    `The fee falls due as each payment reaches you. You owe nothing on money you haven't received.`,
    `This covers every payment under the contract, including any extension. If the award is a place on a framework, it covers payments for the orders you receive through it.`,
    `You will record the result here within 14 days of hearing it, and each payment within 14 days of receiving it.`,
    `You are responsible for checking your response is accurate and for submitting it to the buyer before the deadline.`,
  ];
}

/** Total fee across payments, optionally only those with one status. */
export function totalFees(
  payments: WinFeePaymentRow[],
  status?: WinFeeStatus,
): number {
  const pence = payments
    .filter((p) => !status || p.fee_status === status)
    .reduce((sum, p) => sum + Math.round(Number(p.fee_amount) * 100), 0);
  return pence / 100;
}

/** The result is fixed once a payment has been recorded against it. */
export function canChangeOutcome(payments: WinFeePaymentRow[]): boolean {
  return payments.length === 0;
}
