// No win, no fee: a business pays nothing to find, draft or submit a tender,
// and pays a percentage of the contract value if it wins.
//
// The flow: agree the terms for one tender → export and submit the response →
// record the outcome → a win creates a fee, which the operator invoices.
// Each agreement keeps the rate and wording that were agreed, so changing them
// here only affects agreements made afterwards.

/** 3%, in basis points (hundredths of a percent). */
export const WIN_FEE_RATE_BPS = 300;

/** Change this whenever winFeeTerms() changes, so records show what was agreed. */
export const WIN_FEE_TERMS_VERSION = "2026-12-draft-1";

/** Off unless switched on, so the wording can be legally checked before use. */
export function isWinFeeEnabled(): boolean {
  return process.env.WIN_FEE_ENABLED === "true";
}

export type WinFeeOutcome = "pending" | "won" | "lost" | "withdrawn";
export type WinFeePaymentStatus = "not-due" | "due" | "invoiced" | "paid";

/** A win_fee_agreements row. Postgres numerics can arrive as strings. */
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
  award_value: number | string | null;
  /** Calculated by the database from award_value and fee_rate_bps. */
  fee_amount: number | string | null;
  payment_status: WinFeePaymentStatus;
}

/** Fee in pounds, rounded to the penny. Mirrors the fee_amount column. */
export function winFeeAmount(
  contractValue: number,
  rateBps: number = WIN_FEE_RATE_BPS,
): number {
  const pence = Math.round(contractValue * 100);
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
    `If you are awarded the contract, you pay a fee of ${rate} of the value awarded to you, whatever that value is.`,
    `The value awarded to you is the total contract value in the award notice or your signed contract, excluding VAT. If several suppliers win, only your share counts. If the award is a place on a framework, it is the value of the orders you receive.`,
    `You will record the result here within 14 days of hearing it, with the value awarded to you.`,
    `You are responsible for checking your response is accurate and for submitting it to the buyer before the deadline.`,
  ];
}

/** Whether the outcome can still be changed: not once an invoice has gone out. */
export function canChangeOutcome(status: WinFeePaymentStatus): boolean {
  return status === "not-due" || status === "due";
}
