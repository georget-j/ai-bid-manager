import { NextRequest, NextResponse } from "next/server";
import { requirePlan } from "@/lib/billing";
import { photosFor } from "@/lib/job-photos";
import { getRequestOrgId } from "@/lib/org";
import { getOrgProfile } from "@/lib/procurement/data";
import { getDocTheme, getSupplierPack } from "@/lib/supplier-pack/data";
import {
  generatePackDocx,
  generatePolicyDocx,
  writtenPolicies,
} from "@/lib/supplier-pack/export";

/** The whole pack, or one policy with ?policy=<id>. */
export async function GET(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const denied = await requirePlan(request, orgId);
  if (denied) return denied;
  const [profile, pack, theme] = await Promise.all([
    getOrgProfile(orgId),
    getSupplierPack(orgId),
    getDocTheme(orgId),
  ]);
  if (!profile?.name?.trim()) {
    return NextResponse.json(
      { error: "Add your business name in My business first." },
      { status: 409 },
    );
  }

  const policyId = request.nextUrl.searchParams.get("policy");
  const policy = writtenPolicies(pack).find((p) => p.id === policyId);
  if (policyId && !policy) {
    return NextResponse.json(
      { error: "Tick what you do, and add who is responsible, first." },
      { status: 409 },
    );
  }

  const input = { profile, pack, theme };
  const file = policy
    ? await generatePolicyDocx(policy, input)
    : await generatePackDocx({
        ...input,
        photos: await photosFor(orgId, pack.past_jobs),
      });
  const name = `${profile.name} ${policy?.title ?? "supplier pack"}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  return new NextResponse(file, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${name}.docx"`,
      "Cache-Control": "no-store",
    },
  });
}
