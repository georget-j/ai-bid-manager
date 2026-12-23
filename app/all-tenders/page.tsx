import { PRODUCT_NAME } from "@/lib/product";
import {
  TenderBrowser,
  type TenderSearchParams,
} from "@/components/TenderBrowser";

export const dynamic = "force-dynamic";

export const metadata = { title: `All tenders | ${PRODUCT_NAME}` };

export default async function AllTendersPage({
  searchParams,
}: {
  searchParams: Promise<TenderSearchParams>;
}) {
  return <TenderBrowser params={await searchParams} roofingOnly={false} />;
}
