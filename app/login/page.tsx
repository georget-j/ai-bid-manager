import { safePath } from "@/lib/price";
import { LoginForm } from "./LoginForm";

/** ?next= is where to go afterwards, and ?new=1 opens on "Create account". */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; new?: string }>;
}) {
  const query = await searchParams;
  return (
    <LoginForm next={safePath(query.next) ?? "/"} isNew={query.new === "1"} />
  );
}
