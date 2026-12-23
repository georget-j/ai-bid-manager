"use client";

import { usePathname } from "next/navigation";
import { PageTabs } from "@/components/PageTabs";

/**
 * A tender has two pages for a roofer: the job and their answer. The buyer and
 * evidence gap pages are reached by links, and show as a tab only while open.
 */
export function OpportunityTabs({ id }: { id: string }) {
  const path = usePathname();
  const base = `/opportunities/${id}`;
  const tabs = [
    { href: base, label: "The job" },
    { href: `${base}/rfp`, label: "Your answer" },
  ];
  const linked = [
    { href: `${base}/buyer`, label: "The buyer" },
    { href: `${base}/gaps`, label: "Evidence gaps" },
  ].filter((tab) => tab.href === path);
  return <PageTabs tabs={[...tabs, ...linked]} />;
}
