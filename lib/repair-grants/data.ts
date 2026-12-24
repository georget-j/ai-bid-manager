import { getServiceSupabase } from "@/lib/supabase-service";
import { FRESH_DAYS, stillFresh, type FundedBuilding } from "./funded";

const DAY_MS = 86_400_000;

export async function listFundedBuildings(
  now = new Date(),
): Promise<FundedBuilding[]> {
  const oldest = Math.max(...Object.values(FRESH_DAYS));
  const { data, error } = await getServiceSupabase()
    .from("repair_grants")
    .select(
      "id, list_name, building, recipient, project, roof_work, council, region, amount, awarded_on",
    )
    .gte(
      "awarded_on",
      new Date(now.getTime() - oldest * DAY_MS).toISOString().slice(0, 10),
    )
    .order("awarded_on", { ascending: false })
    .order("id")
    .limit(1000);
  if (error) throw new Error(`repair grants: ${error.message}`);
  return stillFresh((data ?? []) as FundedBuilding[], now);
}
