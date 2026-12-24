import { NextResponse } from "next/server";
import { NotAllowed } from "@/lib/posted-jobs-store";

export const notFound = () =>
  NextResponse.json({ error: "Not found" }, { status: 404 });

/** Runs a change and words what went wrong for the person who asked for it. */
export async function reply(change: () => Promise<void>) {
  try {
    await change();
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof NotAllowed) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("[posted-jobs]", error);
    return NextResponse.json(
      { error: "That didn't save. Try again in a minute." },
      { status: 500 },
    );
  }
}
