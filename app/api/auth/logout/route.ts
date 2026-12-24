import { NextRequest, NextResponse } from "next/server";
import { readBody } from "@/lib/sign-in";
import { getServerSupabase } from "@/lib/supabase-server";

/** Signs out here, or on every device with `{ everywhere: true }`. */
export async function POST(request: NextRequest) {
  const { everywhere } = await readBody(request);
  const supabase = await getServerSupabase();
  await supabase.auth.signOut({
    scope: everywhere === true ? "global" : "local",
  });
  return NextResponse.json({ ok: true });
}
