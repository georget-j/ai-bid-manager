import { NextRequest, NextResponse } from "next/server";
import { getOrCreateOrgForUser, hasPendingInvite } from "@/lib/org";
import { getServiceSupabase } from "@/lib/supabase";
import { getAuthUser } from "@/lib/supabase-server";

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();
    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json(
        { error: "Valid email required" },
        { status: 400 },
      );
    }
    if (!password || typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 },
      );
    }

    const supabase = getServiceSupabase();
    const login = {
      email: email.toLowerCase().trim(),
      password,
      email_confirm: true,
    };
    // A guest becomes the new account, so the work they have done stays with
    // them. Someone invited to a team joins that team instead.
    const visitor = await getAuthUser().catch(() => null);
    const keepWork =
      visitor?.user_metadata?.is_guest === true &&
      !(await hasPendingInvite(login.email));
    const { data, error } = keepWork
      ? await supabase.auth.admin.updateUserById(visitor.id, {
          ...login,
          user_metadata: { is_guest: false },
        })
      : await supabase.auth.admin.createUser(login);

    if (error) {
      console.error("[auth/signup]", error.message);
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (data.user) {
      await getOrCreateOrgForUser(data.user.id, data.user.email ?? "").catch(
        (err) => console.error("[auth/signup] org provision failed:", err),
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
