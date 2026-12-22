import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { syncSource } from "@/lib/procurement/sync";
import { CONNECTORS, findConnector } from "@/lib/procurement/connectors";

interface Params {
  params: Promise<{ name: string }>;
}

export async function POST(request: NextRequest, { params }: Params) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { name } = await params;
  const connector = findConnector(name);

  if (!connector) {
    return NextResponse.json(
      {
        error: `No connector implemented for source "${name}". Available: ${CONNECTORS.map((c) => c.sourceName).join(", ")}`,
      },
      { status: 404 },
    );
  }

  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      fromDate?: string;
      toDate?: string;
    };
    if (body.fromDate) fromDate = new Date(body.fromDate);
    if (body.toDate) toDate = new Date(body.toDate);
  } catch {
    // ignore — use defaults
  }

  try {
    const result = await syncSource(connector, { fromDate, toDate });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed";
    console.error(`[sources/${name}/sync]`, message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
