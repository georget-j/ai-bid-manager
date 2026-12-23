import { PRODUCT_NAME } from "@/lib/product";
import { redirect } from "next/navigation";
import {
  TenderBrowser,
  type TenderSearchParams,
} from "@/components/TenderBrowser";

export const dynamic = "force-dynamic";

export const metadata = { title: `Find work | ${PRODUCT_NAME}` };

// Filters that only exist on /all-tenders. Older saved links use them here.
const ALL_TENDERS_FILTERS = ["sector", "source", "stage", "status"];

export default async function RoofingTendersPage({
  searchParams,
}: {
  searchParams: Promise<TenderSearchParams>;
}) {
  const params = await searchParams;
  if (ALL_TENDERS_FILTERS.some((name) => params[name])) {
    const qs = new URLSearchParams(
      Object.entries(params).filter((e): e is [string, string] => !!e[1]),
    );
    redirect(`/all-tenders?${qs}`);
  }
  return <TenderBrowser params={params} roofingOnly />;
}
