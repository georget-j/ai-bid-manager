import { isGuest as isGuestUser } from "@/lib/guest";
import { PRODUCT_NAME } from "@/lib/product";
import Link from "next/link";
import { PriceCard } from "@/components/PriceCard";
import { getPlan, isBillingEnabled, type Plan } from "@/lib/billing";
import { getRequestOrgId, getRequestOrgRole } from "@/lib/org";
import { billingPath, PRICE, safePath } from "@/lib/price";
import { getAuthUser } from "@/lib/supabase-server";
import { PlanButton } from "./PlanButton";

export const dynamic = "force-dynamic";

export const metadata = { title: `Your plan | ${PRODUCT_NAME}` };

const body = {
  fontSize: 16,
  lineHeight: 1.6,
  color: "var(--ink-2)",
  margin: "0 0 16px",
};
const small = { ...body, fontSize: 15, margin: "14px 0 0" };

function planLines(plan: Plan): { title: string; text: string } {
  const date = plan.date
    ? new Date(plan.date).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Europe/London",
      })
    : null;
  if (plan.state === "stopped") {
    return {
      title: "Your plan has stopped",
      text: "We couldn't take your payment, so downloads are off. Pay the open invoice to switch them back on. Your work is all still here.",
    };
  }
  if (plan.state === "late") {
    return {
      title: "Your last payment didn't go through",
      text: "Everything still works for now. Check your card so it stays that way.",
    };
  }
  if (plan.ending) {
    return {
      title: "Your plan is ending",
      text: `You can keep downloading until ${date}, and you won't be charged again. Your work stays here after that.`,
    };
  }
  return {
    title: "Your plan is active",
    text: `${PRICE} a month covers everyone in your company.${date ? ` It renews on ${date}.` : ""}`,
  };
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; paid?: string }>;
}) {
  const query = await searchParams;
  const next = safePath(query.next);
  const enabled = isBillingEnabled();
  const [user, orgId, role] = await Promise.all([
    getAuthUser(),
    getRequestOrgId(),
    getRequestOrgRole(),
  ]);
  const isGuest = !user || isGuestUser(user);
  const canPay = role === "owner" || role === "admin";

  let plan: Plan | null = null;
  if (enabled && orgId) {
    try {
      plan = await getPlan(orgId);
    } catch (error) {
      console.error("[billing] page:", error);
    }
  }

  let content;
  if (!enabled) {
    content = (
      <PriceCard>
        <p style={{ ...body, margin: 0 }}>
          We aren&apos;t charging yet, so everything is free for now. You will
          only pay if you choose to start a plan.
        </p>
      </PriceCard>
    );
  } else if (!plan) {
    content = (
      <p role="alert" style={body}>
        We couldn&apos;t check your plan just now. Refresh the page to try
        again.
      </p>
    );
  } else if (plan.state !== "none") {
    const { title, text } = planLines(plan);
    content = (
      <div className="card" style={{ padding: 28, maxWidth: 460 }}>
        <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>{title}</h2>
        <p style={body}>{text}</p>
        {next && (
          <p style={{ margin: "0 0 12px" }}>
            <Link href={next} className="btn primary">
              Go back to your download
            </Link>
          </p>
        )}
        {canPay ? (
          <PlanButton label="Change card, see invoices or cancel" next={null} />
        ) : (
          <p style={small}>
            The account owner looks after the card and invoices.
          </p>
        )}
      </div>
    );
  } else {
    content = (
      <PriceCard>
        {isGuest ? (
          <>
            <Link
              href={`/login?new=1&next=${encodeURIComponent(billingPath(next ?? undefined))}`}
              className="btn primary lg"
            >
              Create an account to start
            </Link>
            <p style={small}>Everything you have done so far comes with you.</p>
          </>
        ) : canPay ? (
          <>
            <PlanButton
              label={`Start for ${PRICE} a month`}
              next={next}
              primary
            />
            <p style={small}>
              Paid by card through Stripe. It renews each month until you
              cancel, which you can do here at any time.
            </p>
          </>
        ) : (
          <p style={{ ...body, margin: 0 }}>
            Ask the owner of your account to start the plan. It will cover you
            too.
          </p>
        )}
      </PriceCard>
    );
  }

  return (
    <div style={{ maxWidth: 760 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>Your plan</h1>
        <p className="subtitle">
          {query.paid && plan?.state === "active"
            ? "Thank you. You're all set."
            : "Finding tenders and drafting your answers is free. You pay when you're ready to download."}
        </p>
      </div>
      {content}
    </div>
  );
}
