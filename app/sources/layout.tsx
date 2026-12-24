import { requireOperatorPage } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export default async function SourcesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireOperatorPage("/sources");
  return children;
}
