import { PRODUCT_NAME } from "@/lib/product";
import type { Metadata } from "next";
import "./globals.css";
import { AppSidebar } from "@/components/AppSidebar";
import { AppTopbar } from "@/components/AppTopbar";
import { PhoneTabBar } from "@/components/PhoneTabBar";
import { HelpNavigator } from "@/components/HelpNavigator";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { getAuthUser } from "@/lib/supabase-server";
import { getIsOperator } from "@/lib/admin-auth";
import { getRequestOrgRole } from "@/lib/org";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description:
    "Find council roofing tenders across the UK and get help writing the response.",
};

const FONTS =
  "https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,300..600;1,6..72,400..500&family=Geist:wght@300..600&family=Geist+Mono:wght@400..500&display=swap";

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
    ? await Promise.all([getIsOperator(), getRequestOrgRole()])
    : [false, null];
  const userEmail = user?.email ?? null;
  const isGuest = user?.user_metadata?.is_guest === true;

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
              <AppTopbar />
              <div className="content">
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
