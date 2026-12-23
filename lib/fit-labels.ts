import type { RecommendedAction } from "@/lib/procurement/types";

/** How well a tender suits the firm, in the words every page uses. */
export const FIT_LABELS: Record<
  RecommendedAction,
  { label: string; color: string; bg: string }
> = {
  bid: { label: "Good fit", color: "#059669", bg: "#d1fae5" },
  maybe: { label: "Worth a look", color: "#1d4ed8", bg: "#dbeafe" },
  "needs-review": {
    label: "Check the details",
    color: "#b45309",
    bg: "#fef3c7",
  },
  "do-not-bid": { label: "Poor fit", color: "#dc2626", bg: "#fee2e2" },
};

export function fitLabel(action: string | null | undefined) {
  return FIT_LABELS[action as RecommendedAction] ?? null;
}
