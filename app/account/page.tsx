import Link from "next/link";
import { redirect } from "next/navigation";
import { isOperatorAccount } from "@/lib/admin-auth";
import { isGuest } from "@/lib/guest";
import { safePath } from "@/lib/price";
import { PRODUCT_NAME } from "@/lib/product";
import { recoveryCodeDate } from "@/lib/recovery";
import { hasPhoneCode } from "@/lib/session";
import { getAuthUser } from "@/lib/supabase-server";
import { AccountForms } from "./AccountForms";
import { SignOut } from "./SignOut";

export const dynamic = "force-dynamic";

export const metadata = { title: `Your account | ${PRODUCT_NAME}` };

/** ?setup=1 is someone who runs the site and has to turn phone codes on first. */
export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string; next?: string }>;
}) {
  const query = await searchParams;
  const user = await getAuthUser();
  if (!user) redirect("/login?next=/account");

  if (isGuest(user)) {
    return (
      <div style={{ maxWidth: 640 }}>
        <div className="page-head">
          <h1>You&apos;re a guest</h1>
        </div>
        <div className="card card-pad account-part">
          <p>
            Your work is only in this browser. Create an account to keep it and
            open it on any phone or computer.
          </p>
          <Link href="/login?new=1" className="btn primary">
            Create an account
          </Link>
        </div>
        <div className="card card-pad account-part">
          <h2>Finished on a shared computer?</h2>
          <p>Leaving means you can&apos;t get this work back.</p>
          <SignOut label="Leave and lose my work" />
        </div>
      </div>
    );
  }

  const [codeDate, mustHavePhone] = await Promise.all([
    recoveryCodeDate(user.id),
    isOperatorAccount(),
  ]);
  return (
    <div style={{ maxWidth: 640 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>Your account</h1>
        <p className="subtitle">{user.email}</p>
      </div>
      <AccountForms
        phoneOn={hasPhoneCode(user)}
        mustHavePhone={mustHavePhone}
        setup={query.setup === "1" && !hasPhoneCode(user)}
        next={safePath(query.next)}
        codeMade={
          codeDate &&
          new Date(codeDate).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "Europe/London",
          })
        }
      />
      <div className="card card-pad account-part">
        <h2>Sign out</h2>
        <div className="account-buttons">
          <SignOut label="Sign out here" />
          <SignOut label="Sign out everywhere" everywhere />
        </div>
      </div>
    </div>
  );
}
