"use client";

import { useMemo } from "react";
import { OrgUnitNode, type TreeNode } from "./OrgUnitNode";
import { EmptyState } from "@/components/shared";
import { LayoutGrid } from "lucide-react";
import type { OrgUnitWithCounts, UnitType } from "@/types";

interface OrgUnitTreeProps {
  units: OrgUnitWithCounts[];
  unitTypes: UnitType[];
  canDelete: boolean;
  orgId: string;
  onAddRoot?: () => void;
}

function buildTree(units: OrgUnitWithCounts[], parentId: string | null = null): TreeNode[] {
  return units
    .filter((u) => u.parentId === parentId)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.name.localeCompare(b.name, "mn"))
    .map((u) => ({ ...u, children: buildTree(units, u.id) }));
}

export function OrgUnitTree({ units, unitTypes, canDelete, orgId, onAddRoot }: OrgUnitTreeProps) {
  const tree = useMemo(() => buildTree(units as OrgUnitWithCounts[]), [units]);

  if (tree.length === 0) {
    return (
      <EmptyState
        icon={LayoutGrid}
        title="Нэгжийн бүтэц хоосон байна"
        description="Эхний нэгжийг нэмж эхлэнэ үү."
        action={onAddRoot ? { label: "Нэгж нэмэх", onClick: onAddRoot } : undefined}
      />
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card" style={{ boxShadow: "var(--shadow-sm)" }}>
      <ul className="p-2">
        {tree.map((node, idx) => (
          <OrgUnitNode
            key={node.id}
            node={node}
            depth={0}
            isFirst={idx === 0}
            isLast={idx === tree.length - 1}
            canDelete={canDelete}
            orgId={orgId}
            unitTypes={unitTypes}
          />
        ))}
      </ul>
    </div>
  );
}
