import { randomUUID } from "node:crypto";
import { getServiceSupabase } from "@/lib/supabase-service";
import { confirmMessage } from "./messages";
import { emailSettings, sendEmail } from "./send";

export interface EmailAlert {
  org_id: string;
  email: string;
  regions: string[];
  token: string;
  status: "waiting" | "on" | "off";
  confirmed_at: string | null;
  on_since: string | null;
  asked_at: string | null;
}

const MINUTE_MS = 60_000;
/** Confirmation emails one address can be sent in a day, by everyone together. */
const MAX_ASKS_A_DAY = 3;

function check(error: { message: string } | null) {
  if (error) throw new Error(`email_alerts: ${error.message}`);
}

export async function getEmailAlert(orgId: string): Promise<EmailAlert | null> {
  const { data, error } = await getServiceSupabase()
    .from("email_alerts")
    .select("*")
    .eq("org_id", orgId)
    .maybeSingle();
  check(error);
  return data;
}

export async function getEmailAlertByToken(
  token: string,
): Promise<EmailAlert | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) return null;
  const { data, error } = await getServiceSupabase()
    .from("email_alerts")
    .select("*")
    .eq("token", token)
    .maybeSingle();
  check(error);
  return data;
}

async function update(orgId: string, changes: Partial<EmailAlert>) {
  const { error } = await getServiceSupabase()
    .from("email_alerts")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("org_id", orgId);
  check(error);
}

/**
 * Turn emails on, or change where they cover. An address that hasn't agreed yet
 * is asked first, because anyone can type anyone's. That includes the address an
 * account signed up with, which is never checked. Returns what went wrong, in
 * words for the person, or null.
 */
export async function turnOn(
  orgId: string,
  email: string,
  regions: string[],
): Promise<string | null> {
  const settings = emailSettings();
  if (!settings) return "Emails aren't available yet.";
  const supabase = getServiceSupabase();
  const now = new Date();
  const existing = await getEmailAlert(orgId);
  const sameAddress = existing?.email === email;

  if (sameAddress && existing.confirmed_at) {
    await update(orgId, {
      regions,
      status: "on",
      on_since:
        existing.status === "on" ? existing.on_since : now.toISOString(),
    });
    return null;
  }

  if (
    existing?.asked_at &&
    now.getTime() - Date.parse(existing.asked_at) < MINUTE_MS
  ) {
    return "We've just sent you an email. Give it a minute to arrive.";
  }
  const { count, error: countError } = await supabase
    .from("email_alerts")
    .select("org_id", { count: "exact", head: true })
    .eq("email", email)
    .neq("org_id", orgId)
    .gte("asked_at", new Date(now.getTime() - 1440 * MINUTE_MS).toISOString());
  check(countError);
  if ((count ?? 0) >= MAX_ASKS_A_DAY) {
    return "That address has had several emails from us today. Try again tomorrow.";
  }

  // A new address gets a new link, so the old one can't control it.
  const token = sameAddress ? existing.token : randomUUID();
  const { error } = await supabase.from("email_alerts").upsert(
    {
      org_id: orgId,
      email,
      regions,
      token,
      status: "waiting",
      confirmed_at: null,
      on_since: null,
      asked_at: now.toISOString(),
      updated_at: now.toISOString(),
    },
    { onConflict: "org_id" },
  );
  check(error);

  const failed = await sendEmail(
    settings,
    email,
    confirmMessage({ appUrl: settings.appUrl, token }),
    { token },
  );
  if (!failed) return null;
  await update(orgId, { status: "off", asked_at: null });
  return "We couldn't send to that address. Check it and try again.";
}

/** Turned off on the site. The address has still agreed, so it can go back on. */
export async function turnOff(orgId: string): Promise<void> {
  await update(orgId, { status: "off", on_since: null });
}

/** The person at the address decides, from a link in an email. */
export async function answerFromEmail(
  alert: EmailAlert,
  on: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  if (!on) {
    // Turning it back on from the site has to ask them again.
    await update(alert.org_id, {
      status: "off",
      confirmed_at: null,
      on_since: null,
    });
  } else if (alert.status !== "on") {
    await update(alert.org_id, {
      status: "on",
      confirmed_at: now,
      on_since: now,
    });
  }
}
