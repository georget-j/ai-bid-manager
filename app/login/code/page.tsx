import { redirect } from "next/navigation";
import { safePath } from "@/lib/price";
import { PRODUCT_NAME } from "@/lib/product";
import { hasPhoneCode } from "@/lib/session";
import { getSignIn } from "@/lib/supabase-server";
import { CodeForm } from "./CodeForm";

export const metadata = { title: `Enter your code | ${PRODUCT_NAME}` };

/** The second step of signing in, for accounts with phone codes on. */
export default async function CodePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safePath((await searchParams).next) ?? "/";
  const signIn = await getSignIn();
  if (!signIn) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!hasPhoneCode(signIn.user)) redirect(next);
  return <CodeForm next={next} />;
}
