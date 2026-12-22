import type { SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { escapeHtml } from "@/lib/html";

/** Failures in a row before anyone is told. Most blips clear before this. */
const WARN_AT = 3;

/** Email the admins once when a source has kept failing. Never throws. */
export async function warnAboutFailingSources(
  supabase: SupabaseClient,
  names: string[],
): Promise<void> {
  try {
    const { data } = await supabase
      .from("sources")
      .select("display_name, last_error, last_successful_sync_at")
      .in("name", names)
      // Equal, not at least: one email per run of failures.
      .eq("consecutive_failures", WARN_AT);
    if (!data?.length) return;

    const to = (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean);
    if (!process.env.RESEND_API_KEY || to.length === 0) {
      console.error("[sources] failing:", JSON.stringify(data));
      return;
    }

    const items = data
      .map(
        (s) =>
          `<li><strong>${escapeHtml(s.display_name)}</strong>: complete up to ${
            s.last_successful_sync_at?.slice(0, 10) ?? "never"
          }. ${escapeHtml(s.last_error ?? "")}</li>`,
      )
      .join("");
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.RESEND_FROM_EMAIL ?? "noreply@example.com",
      to,
      subject: `Tender source failing: ${data.map((s) => s.display_name).join(", ")}`,
      html: `<p>These sources failed ${WARN_AT} times in a row. They will keep being retried, up to 12 hours apart, and will catch up from where they stopped.</p><ul>${items}</ul>`,
    });
    if (error) console.error(`[sources] warning email: ${error.message}`);
  } catch (err) {
    console.error("[sources] warning email:", err);
  }
}
