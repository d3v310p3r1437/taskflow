"use client";

import { useRouter } from "next/navigation";
import { UnitCombobox } from "@/components/shared";

type Unit = { id: string; name: string; count?: number };

interface Props {
  units:      Unit[];
  orgUnitId?: string;
}

export function ChildrenFilter({ units, orgUnitId }: Props) {
  const router = useRouter();

  function handleChange(id: string | undefined) {
    const params = new URLSearchParams();
    if (id) params.set("orgUnitId", id);
    router.push(`/hr/children${params.toString() ? "?" + params.toString() : ""}`);
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <UnitCombobox units={units} value={orgUnitId} onChange={handleChange} />
    </div>
  );
}
