import type { StatusVariant } from "@/components/shared/StatusBadge";
import type { WordSearchStatus } from "@/db/schema/wordsearch";

export const WORDSEARCH_STATUS_VARIANT: Record<WordSearchStatus, StatusVariant> = {
  draft: "neutral",
  published: "success",
  closed: "info",
};
