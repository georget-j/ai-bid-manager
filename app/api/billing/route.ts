import { NextRequest, NextResponse } from "next/server";
import { billingUrl, isBillingEnabled } from "@/lib/billing";
import { getRequestOrgId, requireOrgRole } from "@/lib/org";
import { safePath } from "@/lib/price";
import { getAuthUser } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

/** The Stripe page to open: payment, or managing the plan if there is one. */
export async function POST(request: NextRequest) {
  if (!isBillingEnabled()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  const denied = await requireOrgRole("admin");
  if (denied) return denied;
  const [user, orgId] = await Promise.all([getAuthUser(), getRequestOrgId()]);
  if (!user?.email || !orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    next?: unknown;
  } | null;
  try {
    const result = await billingUrl({
      orgId,
      email: user.email,
      origin: process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin,
      returnTo: safePath(body?.next),
    });
    return NextResponse.json(result, { status: "error" in result ? 409 : 200 });
  } catch (error) {
    console.error("[billing]", error);
    return NextResponse.json(
      { error: "We couldn't open the payment page. Try again in a minute." },
      { status: 502 },
    );
  }
}
