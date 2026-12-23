import { PRODUCT_NAME } from "@/lib/product";
import Link from "next/link";
import { PriceCard } from "@/components/PriceCard";
import { isBillingEnabled } from "@/lib/billing";
import { PRICE } from "@/lib/price";

export const dynamic = "force-dynamic";

export const metadata = {
  title: `Pricing | ${PRODUCT_NAME}`,
  description: `${PRICE} a month for each company. No cut of what you win.`,
};

export default function PricingPage() {
  return (
    <>
      <h1
        style={{
          fontFamily: "var(--font-serif)",
          fontSize: 36,
          lineHeight: 1.2,
          marginBottom: 16,
        }}
      >
        One company, <em>one price.</em>
      </h1>
      <p
        style={{
          fontSize: 16,
          color: "var(--ink-2)",
          lineHeight: 1.7,
          maxWidth: 540,
          marginBottom: 32,
        }}
      >
        Finding roofing tenders and drafting your answers is free. Start the
        plan when you&apos;re ready to download your response and send it.
      </p>
      <PriceCard>
        <Link href="/opportunities" className="btn primary lg">
          See open roofing tenders
        </Link>
        <p
          style={{
            fontSize: 13,
            lineHeight: 1.6,
            color: "var(--ink-2)",
            margin: "14px 0 0",
          }}
        >
          {isBillingEnabled()
            ? "Paid by card each month. Cancel at any time."
            : "We aren't charging yet, so everything is free for now."}
        </p>
      </PriceCard>
    </>
  );
}
