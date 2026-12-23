import { FIND_WORK_TABS, PageTabs } from "@/components/PageTabs";
import type { LocalBuyer } from "@/lib/buyers-near";
import { listLocalBuyers } from "@/lib/local-buyers";
import { getRequestOrgId } from "@/lib/org";
import { getOrgProfile } from "@/lib/procurement/data";
import { getSupplierPack } from "@/lib/supplier-pack/data";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";
import { BuyerList } from "./BuyerList";

export const dynamic = "force-dynamic";

export const metadata = { title: "Who buys near you" };

export default async function LocalBuyersPage() {
  const orgId = await getRequestOrgId();
  const [profile, pack, buyers] = await Promise.all([
    orgId ? getOrgProfile(orgId) : null,
    orgId ? getSupplierPack(orgId) : EMPTY_PACK,
    listLocalBuyers().catch((error): LocalBuyer[] | null => {
      console.error(error);
      return null;
    }),
  ]);
  return (
    <div style={{ maxWidth: 960 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>Find work</h1>
        <p className="subtitle">
          Many roofing jobs are never advertised. The buyer asks a few firms it
          knows for a price. These buyers have paid for roofing in the last
          year, so introduce yourself before the next job.
        </p>
      </div>
      <PageTabs tabs={FIND_WORK_TABS} />
      {buyers === null ? (
        <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
          We couldn’t load the buyers. Try again in a minute.
        </p>
      ) : (
        <BuyerList buyers={buyers} profile={profile} pack={pack} />
      )}
    </div>
  );
}
