import Link from "next/link";
import { canDownload } from "@/lib/billing";
import { getRequestOrgId } from "@/lib/org";
import { listPortals } from "@/lib/portals";
import { getOrgProfile } from "@/lib/procurement/data";
import { getLogoPng, getSupplierPack } from "@/lib/supplier-pack/data";
import { listFrameworks } from "@/lib/supplier-pack/frameworks";
import { EMPTY_PACK } from "@/lib/supplier-pack/types";
import { Finder } from "./Finder";
import { PackEditor } from "./PackEditor";
import { PAPERWORK_PATH } from "./paths";
import { Worries } from "./Worries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Supplier lists" };

export default async function SupplierListsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const paperwork = (await searchParams).tab === "paperwork";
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
          list. Find one to join, then get your paperwork ready once for all of
          them.
        </p>
      </div>
      <nav
        aria-label="Supplier lists"
        style={{ display: "flex", gap: 8, marginBottom: 20 }}
      >
        {[
          { href: "/supplier-lists", label: "Lists to join", on: !paperwork },
          { href: PAPERWORK_PATH, label: "My paperwork", on: paperwork },
        ].map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={t.on ? "btn primary" : "btn"}
            aria-current={t.on ? "page" : undefined}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {paperwork ? <Paperwork /> : <Lists />}
    </div>
  );
}

async function Lists() {
  const orgId = await getRequestOrgId();
  const [profile, pack, { supplierLists }, frameworks] = await Promise.all([
    orgId ? getOrgProfile(orgId) : null,
    orgId ? getSupplierPack(orgId) : EMPTY_PACK,
    listPortals(),
    listFrameworks(),
  ]);
  return (
    <>
      <Finder
        profile={profile}
        pack={pack}
        lists={supplierLists}
        frameworks={frameworks}
      />
      <Worries />
      <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 20 }}>
        The marks compare a list’s published rules with what you’ve told us. The
        buyer decides who gets on, and can change its rules, so read them before
        you apply.
      </p>
    </>
  );
}

async function Paperwork() {
  const orgId = await getRequestOrgId();
  const [profile, pack, logo, unlocked] = await Promise.all([
    orgId ? getOrgProfile(orgId) : null,
    orgId ? getSupplierPack(orgId) : EMPTY_PACK,
    orgId ? getLogoPng(orgId) : null,
    canDownload(orgId),
  ]);
  return (
    <PackEditor
      profile={profile}
      initialPack={pack}
      initialLogo={
        logo ? `data:image/png;base64,${logo.toString("base64")}` : null
      }
      locked={!unlocked}
    />
  );
}
