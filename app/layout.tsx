import { isGuest as isGuestUser } from "@/lib/guest";
import { PRODUCT_NAME } from "@/lib/product";
import type { Metadata } from "next";
import "./globals.css";
import { AppSidebar } from "@/components/AppSidebar";
import { AiStoppedNotice } from "@/components/AiStoppedNotice";
import { AppTopbar } from "@/components/AppTopbar";
import { PhoneTabBar } from "@/components/PhoneTabBar";
import { HelpNavigator } from "@/components/HelpNavigator";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { getAuthUser } from "@/lib/supabase-server";
import { isOperatorAccount } from "@/lib/admin-auth";
import { getRequestOrgRole } from "@/lib/org";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description:
    "Find council roofing tenders across the UK and get help writing the response.",
};

const FONTS =
  "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..112,400..750&display=swap";

const isDemoMode =
  process.env.DEMO_MODE === "true" && process.env.NODE_ENV !== "production";

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = isDemoMode ? null : await getAuthUser();
  const showNav = isDemoMode || !!user;
  const [isOperator, orgRole] = showNav
    ? await Promise.all([isOperatorAccount(), getRequestOrgRole()])
    : [false, null];
  const userEmail = user?.email ?? null;
  const isGuest = isGuestUser(user);

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin=""
        />
        <link href={FONTS} rel="stylesheet" />
      </head>
      <body>
        {showNav ? (
          <div className="app">
            <AppSidebar
              isOperator={isOperator}
              orgRole={orgRole}
              userEmail={userEmail}
              isGuest={isGuest}
            />
            <div className="main">
              <AppTopbar isGuest={isGuest} />
              <div className="content">
                {isOperator && <AiStoppedNotice />}
                <ErrorBoundary>{children}</ErrorBoundary>
              </div>
            </div>
            <PhoneTabBar />
          </div>
        ) : (
          <ErrorBoundary>{children}</ErrorBoundary>
        )}
        {showNav && <HelpNavigator />}
      </body>
    </html>
  );
}
