import { FIND_WORK_TABS, PageTabs } from "@/components/PageTabs";
import { listLocalWork } from "@/lib/local-buyers";
import { listFundedBuildings } from "@/lib/repair-grants/data";
import { getRequestOrgId } from "@/lib/org";
import { getOrgProfile } from "@/lib/procurement/data";
import { getSupplierPack } from "@/lib/supplier-pack/data";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";
import { BuyerList } from "./BuyerList";

export const dynamic = "force-dynamic";

export const metadata = { title: "Coming up and buyers" };

export default async function LocalBuyersPage() {
  const orgId = await getRequestOrgId();
  const [profile, pack, work, funded] = await Promise.all([
    orgId ? getOrgProfile(orgId) : null,
    orgId ? getSupplierPack(orgId) : EMPTY_PACK,
    listLocalWork().catch((error) => {
      console.error(error);
      return null;
    }),
    listFundedBuildings().catch((error) => {
      console.error(error);
      return [];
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
          Get in early. See roofing jobs before they open, and introduce
          yourself to buyers, who often just ask firms they know for a price.
        </p>
      </div>
      <PageTabs tabs={FIND_WORK_TABS} />
      {work === null ? (
        <p role="alert" style={{ fontSize: 15, color: "var(--danger)" }}>
          We couldn’t load the buyers. Try again in a minute.
        </p>
      ) : (
        <BuyerList {...work} funded={funded} profile={profile} pack={pack} />
      )}
    </div>
  );
}
