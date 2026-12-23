import { Resend } from "resend";
import { PRODUCT_NAME } from "@/lib/product";
import type { Message } from "./messages";

interface Settings {
  apiKey: string;
  from: string;
  appUrl: string;
}

/** Null until an email account is connected. Nothing is offered before then. */
export function emailSettings(): Settings | null {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  return apiKey && from && appUrl ? { apiKey, from, appUrl } : null;
}

/** Sends one email. Returns the error's name, or null when it was accepted. */
export async function sendEmail(
  settings: Settings,
  to: string,
  message: Message,
  options: { token: string; idempotencyKey?: string },
): Promise<string | null> {
  const { error } = await new Resend(settings.apiKey).emails.send(
    {
      from: settings.from.includes("<")
        ? settings.from
        : `${PRODUCT_NAME} <${settings.from}>`,
      to,
      ...message,
      headers: {
        // Lets Gmail and Outlook show their own unsubscribe button.
        "List-Unsubscribe": `<${settings.appUrl}/api/email-alerts/${options.token}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    },
    options.idempotencyKey
      ? { idempotencyKey: options.idempotencyKey }
      : undefined,
  );
  if (error) console.error(`[email-alerts] ${error.name}: ${error.message}`);
  return error?.name ?? null;
}
