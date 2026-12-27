import { safePath } from "@/lib/price";
import { hasPhoneCode } from "@/lib/session";
import { getServerSupabase } from "@/lib/supabase-server";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const redirectTo = safePath(searchParams.get("redirectTo")) ?? "/";
  // client_id is set when an agency admin sends a client invite link
  const clientId = searchParams.get("client_id");

  if (code) {
    const supabase = await getServerSupabase();
    const { data: sessionData, error } =
      await supabase.auth.exchangeCodeForSession(code);
    if (!error && sessionData.user) {
      // Provision org membership on first login (no-op if already a member)
      const { getOrCreateOrgForUser } = await import("@/lib/org");
      const orgId = await getOrCreateOrgForUser(
        sessionData.user.id,
        sessionData.user.email ?? "",
      ).catch((err) => {
        console.error("[auth/callback] org provision failed:", err);
        return null;
      });

      // If this login came from a client invite link, link the client record
      // to the new org. The invited_email check prevents URL-spoofing.
      if (clientId && orgId && sessionData.user.email) {
        const { getServiceSupabase } = await import("@/lib/supabase-service");
        const svc = getServiceSupabase();
        await svc
          .from("clients")
          .update({
            client_org_id: orgId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", clientId)
          .eq("invited_email", sessionData.user.email)
          .is("client_org_id", null); // only link once
      }

      // The link stands in for their password, not for the code from their phone.
      return NextResponse.redirect(
        new URL(
          hasPhoneCode(sessionData.user)
            ? `/login/code?next=${encodeURIComponent(redirectTo)}`
            : redirectTo,
          origin,
        ),
      );
    }
  }

  return NextResponse.redirect(new URL("/auth/error", origin));
}
