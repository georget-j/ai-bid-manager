import type { Metadata } from "next";
import { getEmailAlertByToken } from "@/lib/email-alerts/store";
import { PRODUCT_NAME } from "@/lib/product";
import { EmailAnswer } from "./EmailAnswer";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Roofing tender emails | ${PRODUCT_NAME}`,
  robots: { index: false },
  // The address holds a secret, so don't pass it to other sites.
  referrer: "no-referrer",
};

/** Where the links in our emails lead. Works on any device, signed in or not. */
export default async function EmailAlertsPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const alert = await getEmailAlertByToken(token);
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "40px 20px" }}>
      {alert ? (
        <EmailAnswer
          token={token}
          email={alert.email}
          regions={alert.regions}
          initial={alert.status}
        />
      ) : (
        <>
          <h1 className="serif" style={{ fontSize: 30, marginBottom: 12 }}>
            This link has stopped working
          </h1>
          <p style={{ fontSize: 15, color: "var(--ink-2)" }}>
            We don&apos;t send emails to the address it was for.
          </p>
        </>
      )}
    </main>
  );
}
