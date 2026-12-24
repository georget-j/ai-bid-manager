import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { repairGrantHealth } from "@/lib/repair-grants/sync";
import { getServiceSupabase } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const supabase = getServiceSupabase();
  const { data, error } = await supabase.rpc("catalog_health");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const grants = await repairGrantHealth(supabase).catch((err) => {
    console.error(err);
    return [];
  });
  return NextResponse.json({ ...data, sources: [...data.sources, ...grants] });
}
