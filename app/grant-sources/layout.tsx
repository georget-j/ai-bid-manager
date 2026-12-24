import { requireOperatorPage } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export default async function GrantSourcesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireOperatorPage("/grant-sources");
  return children;
}
