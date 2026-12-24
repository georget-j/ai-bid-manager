import type { User } from "@supabase/supabase-js";
import { getServiceSupabase } from "./supabase-service";

/**
 * Whether this account runs the site: it has a row in admin_users. Goes by account
 * id, because signing up doesn't prove that an email address is yours. If the list
 * can't be read, the answer is no. Used by the middleware too, so keep it light.
 */
export async function isAdminUser(user: User | null): Promise<boolean> {
  if (!user || user.user_metadata?.is_guest === true) return false;
  const { data, error } = await getServiceSupabase()
    .from("admin_users")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) console.error("[admin-users]", error.message);
  return !!data;
}
