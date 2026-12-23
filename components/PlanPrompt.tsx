import Link from "next/link";
import { billingPath, PRICE } from "@/lib/price";

/** Shown in place of a download until the company has a plan. */
export function PlanPrompt({
  what,
  returnTo,
}: {
  what: string;
  returnTo: string;
}) {
  return (
    <div>
      <Link href={billingPath(returnTo)} className="btn primary">
        Start your plan to {what}
      </Link>
      <p style={{ fontSize: 15, color: "var(--ink-2)", margin: "10px 0 0" }}>
        {PRICE} a month covers everyone in your company and every tender. Cancel
        at any time.
      </p>
    </div>
  );
}
