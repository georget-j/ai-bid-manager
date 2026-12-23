import { NextRequest, NextResponse } from "next/server";
import {
  answerFromEmail,
  getEmailAlertByToken,
} from "@/lib/email-alerts/store";

/**
 * Turns emails on or off from an email. Our page sends {"on": true} or
 * {"on": false}. Gmail and Outlook's own unsubscribe buttons post a form here
 * instead, so anything that isn't a clear "on" stops the emails. There is no GET,
 * because mail scanners open every link.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const alert = await getEmailAlertByToken((await params).token);
  if (!alert) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await request.json().catch(() => null);
  const on = body?.on === true;
  await answerFromEmail(alert, on);
  return NextResponse.json({ status: on ? "on" : "off" });
}
