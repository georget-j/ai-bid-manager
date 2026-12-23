import Link from "next/link";
import { redirect } from "next/navigation";
import { formatRate, isWinFeeEnabled, WIN_FEE_RATE_BPS } from "@/lib/win-fee";

export const metadata = {
  title: "Pricing | AI Bid Manager",
  description: "No win, no fee help with council roofing tenders.",
};

export default function PricingPage() {
  // The fee is off until its terms are checked. Until then the older plans stand.
  if (!isWinFeeEnabled()) redirect("/plans");
  return (
    <div style={{ maxWidth: 560, margin: "0 auto", textAlign: "center" }}>
      <div
        className="eyebrow"
        style={{ marginBottom: 12, color: "var(--accent)" }}
      >
        Pricing
      </div>
      <h1
        style={{
          fontFamily: "var(--font-serif)",
          fontSize: 36,
          lineHeight: 1.2,
          marginBottom: 16,
        }}
      >
        No win, <em>no fee.</em>
      </h1>
      <p
        style={{
          fontSize: 16,
          color: "var(--ink-2)",
          lineHeight: 1.7,
          marginBottom: 24,
        }}
      >
        {`Finding tenders and preparing your response is free. If you win, you pay ${formatRate(WIN_FEE_RATE_BPS)} of each payment you receive for the contract, as it arrives. If you don't, you pay nothing. You see and agree the terms for each tender before you download your response.`}
      </p>
      <Link href="/login" className="btn primary">
        Get started
      </Link>
    </div>
  );
}
