import type { StatusVariant } from "@/components/shared/StatusBadge";
import { CROSSWORD_STATUS, type CrosswordStatus } from "@/db/schema/crossword";

/** DB-ээс уншсан түүхий утгыг аюулгүй нарийвчлана (CHECK constraint байхгүй тул). */
export function normalizeCrosswordStatus(value: string): CrosswordStatus {
  return (CROSSWORD_STATUS as readonly string[]).includes(value)
    ? (value as CrosswordStatus)
    : "draft";
}

export const CROSSWORD_STATUS_VARIANT: Record<CrosswordStatus, StatusVariant> = {
  draft: "neutral",
  published: "success",
  closed: "info",
};
