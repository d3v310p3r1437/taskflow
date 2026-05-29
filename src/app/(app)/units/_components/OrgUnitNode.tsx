"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2, LayoutGrid, Layers, DoorOpen, Users,
  ChevronRight, ChevronDown, Pencil, Power, Trash2, Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/shared";
import { ConfirmDialog } from "@/components/shared";
import { toggleOrgUnitActive, deleteOrgUnit } from "@/server/actions/org-units";
import type { OrgUnitType } from "@/lib/validators/org-units";
import { ORG_UNIT_TYPE_LABELS } from "@/lib/validators/org-units";
import type { OrgUnit } from "@/types";

export interface TreeNode extends OrgUnit {
  children: TreeNode[];
}

const TYPE_ICONS: Record<OrgUnitType, React.ElementType> = {
  branch: Building2,
  department: LayoutGrid,
  division: Layers,
  office: DoorOpen,
  team: Users,
};

interface OrgUnitNodeProps {
  node: TreeNode;
  depth: number;
  canDelete: boolean;
  orgId: string;
}

export function OrgUnitNode({ node, depth, canDelete, orgId }: OrgUnitNodeProps) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(depth < 2);
  const [isPending, startTransition] = useTransition();
  const [toggleOpen, setToggleOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const Icon = node.type ? TYPE_ICONS[node.type as OrgUnitType] : Building2;
  const hasChildren = node.children.length > 0;
  const typeLabel = node.type ? ORG_UNIT_TYPE_LABELS[node.type as OrgUnitType] : "—";

  function handleToggle() {
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        await toggleOrgUnitActive(node.id);
        router.refresh();
        resolve();
      });
    });
  }

  function handleDelete() {
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deleteOrgUnit(node.id);
        if (!result.ok) {
          alert(result.error);
        } else {
          router.refresh();
        }
        resolve();
      });
    });
  }

  return (
    <li className="select-none">
      {/* Row */}
      <div
        className={cn(
          "group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/50",
          !node.isActive && "opacity-50"
        )}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
      >
        {/* Expand toggle */}
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className={cn(
            "flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground",
            !hasChildren && "invisible"
          )}
          aria-label={expanded ? "Хураах" : "Дэлгэх"}
        >
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>

        {/* Type icon */}
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />

        {/* Name + meta */}
        <span className="flex-1 font-medium text-foreground">{node.name}</span>
        {node.code && (
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
            {node.code}
          </span>
        )}
        <span className="hidden text-xs text-muted-foreground sm:block">{typeLabel}</span>
        <StatusBadge
          variant={node.isActive ? "success" : "neutral"}
          label={node.isActive ? "Идэвхтэй" : "Идэвхгүй"}
          className="hidden sm:inline-flex"
        />

        {/* Actions (visible on hover) */}
        <div className="ml-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <Link
            href={`/units/new?parent=${node.id}&org=${orgId}`}
            className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Дэд нэгж нэмэх"
          >
            <Plus className="h-3.5 w-3.5" />
          </Link>
          <Link
            href={`/units/${node.id}/edit?org=${orgId}`}
            className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Засах"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Link>
          <button
            onClick={() => setToggleOpen(true)}
            disabled={isPending}
            className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            title={node.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
          >
            <Power className="h-3.5 w-3.5" />
          </button>
          {canDelete && (
            <button
              onClick={() => setDeleteOpen(true)}
              disabled={isPending}
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
              title="Устгах"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Children */}
      {hasChildren && expanded && (
        <ul>
          {node.children.map((child) => (
            <OrgUnitNode
              key={child.id}
              node={child}
              depth={depth + 1}
              canDelete={canDelete}
              orgId={orgId}
            />
          ))}
        </ul>
      )}

      {/* Toggle confirm */}
      <ConfirmDialog
        open={toggleOpen}
        onOpenChange={setToggleOpen}
        title={node.isActive ? "Идэвхгүй болгох уу?" : "Идэвхжүүлэх үү?"}
        description={
          node.isActive
            ? `"${node.name}" болон түүний бүх дэд нэгжүүд идэвхгүй болно.`
            : `"${node.name}" нэгжийг идэвхжүүлэх гэж байна. Дэд нэгжүүд өөрчлөгдөхгүй.`
        }
        onConfirm={handleToggle}
        variant={node.isActive ? "destructive" : "default"}
        confirmLabel={node.isActive ? "Идэвхгүй болгох" : "Идэвхжүүлэх"}
      />

      {/* Delete confirm */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Нэгж устгах уу?"
        description={`"${node.name}" нэгжийг бүрмөсөн устгах гэж байна. Энэ үйлдлийг буцааж болохгүй.`}
        onConfirm={handleDelete}
        variant="destructive"
        confirmLabel="Устгах"
      />
    </li>
  );
}
