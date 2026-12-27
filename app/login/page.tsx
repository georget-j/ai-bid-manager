import { redirect } from "next/navigation";
import { isOperatorPath } from "@/components/nav-items";
import { isGuest } from "@/lib/guest";
import { firmName, whyCannotLeave } from "@/lib/join-firm";
import { findInvite } from "@/lib/org";
import { safePath } from "@/lib/price";
import { PRODUCT_NAME } from "@/lib/product";
import { getAuthUser } from "@/lib/supabase-server";
import { JoinFirm } from "./JoinFirm";
import { LoginForm } from "./LoginForm";

export const metadata = { title: `Sign in | ${PRODUCT_NAME}` };

/**
 * ?next= is where to go afterwards, ?new=1 opens on "Create account" and
 * ?invite= is from a link a colleague sent. Someone with an account signs in with
 * it, comes back here and says whether to move firm.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; new?: string; invite?: string }>;
}) {
  const query = await searchParams;
  const next = safePath(query.next) ?? "/";
  const invite = typeof query.invite === "string" ? query.invite : null;
  const user = await getAuthUser();
  const guest = isGuest(user);
  if (user && !guest) {
    if (!invite) redirect(next);
    const found = await findInvite(invite, user.email!.toLowerCase());
    return (
      <JoinFirm
        invite={invite}
        email={user.email!}
        firm={found && (await firmName(found.org_id))}
        problem={found && (await whyCannotLeave(user.id))}
      />
    );
  }
  return (
    <LoginForm
      next={next}
      isNew={query.new === "1" || invite !== null}
      invite={invite}
      isGuest={guest}
      forOperator={isOperatorPath(next)}
    />
  );
}
