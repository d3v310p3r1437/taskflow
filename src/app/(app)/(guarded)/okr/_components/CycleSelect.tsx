"use client";

import { useRouter, usePathname } from "next/navigation";
import { CalendarRange } from "lucide-react";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/shared";
import { OKR_CYCLE_STATUS_LABELS, type OkrCycleStatus } from "@/db/schema/okr";
import { formatDate } from "@/lib/utils/format";

type CycleOption = {
  id: string; title: string; periodStart: string; periodEnd: string; status: OkrCycleStatus;
};

const STATUS_VARIANT: Record<OkrCycleStatus, "neutral" | "success" | "info"> = {
  draft: "neutral", active: "success", closed: "info",
};

export function CycleSelect({ cycles, selectedId }: { cycles: CycleOption[]; selectedId: string }) {
  const router = useRouter();
  const pathname = usePathname();

  const selected = cycles.find((c) => c.id === selectedId);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <CalendarRange className="h-5 w-5 text-muted-foreground" />
      <Select value={selectedId} onValueChange={(v) => router.push(`${pathname}?cycle=${v}`)}>
        <SelectTrigger className="w-72"><SelectValue placeholder="Мөчлөг сонгох" /></SelectTrigger>
        <SelectContent>
          {cycles.map((c) => (
            <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selected && (
        <>
          <span className="text-sm text-muted-foreground">
            {formatDate(selected.periodStart)} — {formatDate(selected.periodEnd)}
          </span>
          <StatusBadge variant={STATUS_VARIANT[selected.status]} label={OKR_CYCLE_STATUS_LABELS[selected.status]} />
        </>
      )}
    </div>
  );
}
