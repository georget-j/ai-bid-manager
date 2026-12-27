"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function BackLink() {
  const bid = useSearchParams().get("bid");
  if (!bid || !/^[\w-]+$/.test(bid)) return null;
  return (
    <Link
      href={`/opportunities/${bid}/rfp`}
      className="btn"
      style={{ marginBottom: 16 }}
    >
      ← Back to your answer
    </Link>
  );
}

/** For a page someone was sent to from a bid, with ?bid= in the address. */
export function BackToBid() {
  return (
    <Suspense>
      <BackLink />
    </Suspense>
  );
}
