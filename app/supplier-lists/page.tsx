import Link from "next/link";
import { canDownload } from "@/lib/billing";
import { getRequestOrgId } from "@/lib/org";
import { listPortals } from "@/lib/portals";
import { getOrgProfile } from "@/lib/procurement/data";
import { getLogoPng, getSupplierPack } from "@/lib/supplier-pack/data";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";
import { PackEditor } from "./PackEditor";
import { Worries } from "./Worries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Supplier lists" };

export default async function SupplierListsPage() {
  const orgId = await getRequestOrgId();
  const [profile, pack, logo, { supplierLists, checkedOn }, unlocked] =
    await Promise.all([
      orgId ? getOrgProfile(orgId) : null,
      orgId ? getSupplierPack(orgId) : EMPTY_PACK,
      orgId ? getLogoPng(orgId) : null,
      listPortals(),
      canDownload(orgId),
    ]);
  return (
    <div style={{ maxWidth: 760 }}>
      <div
        className="page-head"
        style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}
      >
        <h1>
          Get on <em>supplier lists</em>
        </h1>
        <p className="subtitle">
          Many councils and housing associations only invite firms on their
          list. Fill this in once. We write the paperwork in your branding,
          ready to check, sign and send with each application.
        </p>
      </div>
      <Worries />
      <PackEditor
        profile={profile}
        initialPack={pack}
        initialLogo={
          logo ? `data:image/png;base64,${logo.toString("base64")}` : null
        }
        lists={supplierLists}
        locked={!unlocked}
      />
      <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 20 }}>
        Lists last checked{" "}
        {new Date(checkedOn).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
        . Each one sets its own rules, so read them before you apply. To search
        for open jobs elsewhere, see{" "}
        <Link href="/more-portals" style={{ color: "var(--accent)" }}>
          More portals
        </Link>
        .
      </p>
    </div>
  );
}
