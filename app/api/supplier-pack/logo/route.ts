import { NextRequest, NextResponse } from "next/server";
import { readPng } from "@/lib/brand";
import { getRequestOrgId } from "@/lib/org";
import { getLogoPng, saveSupplierPack } from "@/lib/supplier-pack/data";

// The browser shrinks the logo and turns it into a PNG first, so anything
// bigger than this didn't come from our page.
const MAX_BYTES = 500_000;
const MAX_SIDE = 2000;

const unauthorised = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });

export async function GET() {
  const orgId = await getRequestOrgId();
  if (!orgId) return unauthorised();
  const png = await getLogoPng(orgId);
  if (!png) return NextResponse.json({ error: "No logo" }, { status: 404 });
  return new NextResponse(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  });
}

export async function PUT(request: NextRequest) {
  const orgId = await getRequestOrgId();
  if (!orgId) return unauthorised();
  const png = new Uint8Array(await request.arrayBuffer());
  const logo = png.length <= MAX_BYTES ? readPng(png) : null;
  if (!logo || logo.width > MAX_SIDE || logo.height > MAX_SIDE) {
    return NextResponse.json(
      { error: "That logo couldn’t be used. Try a smaller PNG or JPG." },
      { status: 400 },
    );
  }
  await saveSupplierPack(orgId, {
    logo_png: Buffer.from(png).toString("base64"),
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const orgId = await getRequestOrgId();
  if (!orgId) return unauthorised();
  await saveSupplierPack(orgId, { logo_png: null });
  return NextResponse.json({ ok: true });
}
