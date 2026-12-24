import { isGuest } from "@/lib/guest";
import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { emailSettings } from "@/lib/email-alerts/send";
import { getEmailAlert, turnOff, turnOn } from "@/lib/email-alerts/store";
import { getRequestOrgId } from "@/lib/org";
import { getOrgProfile } from "@/lib/procurement/data";
import { checkRateLimit } from "@/lib/rate-limit";
import { getAuthUser } from "@/lib/supabase-server";

const Body = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  regions: z.array(z.string().max(60)).max(20).default([]),
});

const signedOut = () =>
  NextResponse.json({ error: "Authentication required" }, { status: 401 });

/** What the switch shows. The link's secret stays on the server. */
async function current(orgId: string) {
  const alert = await getEmailAlert(orgId);
  return NextResponse.json({
    available: true,
    status: alert?.status ?? "off",
    email: alert?.email ?? "",
    regions: alert?.regions ?? [],
  });
}

export async function GET() {
  const orgId = await getRequestOrgId();
  if (!orgId || !emailSettings()) {
    return NextResponse.json({ available: false });
  }
  if (await getEmailAlert(orgId)) return current(orgId);

  // First time: start from what we already know.
  const [user, profile] = await Promise.all([
    getAuthUser(),
    getOrgProfile(orgId),
  ]);
  const guest = isGuest(user);
  return NextResponse.json({
    available: true,
    status: "off",
    email: guest ? "" : (user?.email ?? ""),
    regions: profile?.regions ?? [],
  });
}

export async function POST(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) return signedOut();
  const limited = await checkRateLimit(request, "email_alerts");
  if (limited) return limited;

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid email address." },
      { status: 400 },
    );
  }
  const problem = await turnOn(orgId, parsed.data.email, parsed.data.regions);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  return current(orgId);
}

export async function DELETE() {
  const orgId = await getRequestOrgId();
  if (!orgId) return signedOut();
  await turnOff(orgId);
  return current(orgId);
}
