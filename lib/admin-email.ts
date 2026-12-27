import { Resend } from "resend";

/** Email the admins. False if no email account is connected. */
export async function emailAdmins(
  subject: string,
  html: string,
): Promise<boolean> {
  const to = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  if (!process.env.RESEND_API_KEY || to.length === 0) return false;

  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.RESEND_FROM_EMAIL ?? "noreply@example.com",
    to,
    subject,
    html,
  });
  if (error) throw new Error(error.message);
  return true;
}
