"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2, LayoutGrid, Layers, DoorOpen, Users, Briefcase,
  FolderOpen, Globe,
  ChevronRight, ChevronDown, ChevronUp, Pencil, Power, Trash2, Plus,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { StatusBadge, ConfirmDialog } from "@/components/shared";
import { usePermissions } from "@/components/providers/permissions-provider";
import { toggleOrgUnitActive, deleteOrgUnit, moveOrgUnit } from "@/server/actions/org-units";
import type { OrgUnitWithCounts, UnitType } from "@/types";

const ICON_MAP: Record<string, LucideIcon> = {
  Building2, LayoutGrid, Layers, DoorOpen, Users, Briefcase, FolderOpen, Globe,
};

export interface TreeNode extends OrgUnitWithCounts {
  children: TreeNode[];
}

interface OrgUnitNodeProps {
  node: TreeNode;
  depth: number;
  isFirst: boolean;
  isLast: boolean;
  canDelete: boolean;
  orgId: string;
  unitTypes: UnitType[];
}

export function OrgUnitNode({ node, depth, isFirst, isLast, canDelete, orgId, unitTypes }: OrgUnitNodeProps) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(depth < 2);
  const [isPending, startTransition] = useTransition();
  const [toggleOpen, setToggleOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const perms = usePermissions();
  const canMove = perms.includes("*") || perms.includes("units:update");

  function handleMove(direction: "up" | "down") {
    startTransition(async () => {
      await moveOrgUnit(node.id, direction);
      router.refresh();
    });
  }

  const unitType = node.unitTypeId ? unitTypes.find((t) => t.id === node.unitTypeId) : null;
  const Icon: LucideIcon = unitType?.icon ? (ICON_MAP[unitType.icon] ?? Building2) : Building2;
  const typeLabel = unitType?.name ?? "—";
  const hasChildren = node.children.length > 0;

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
          toast.error(result.error);
        } else {
          router.refresh();
        }
        resolve();
      });
    });
  }

  return (
    <li className="select-none">
      <div
        className={cn(
          "group flex items-center gap-2 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-muted/50",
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
        <span className="min-w-0 flex-1 break-words font-medium text-foreground">{node.name}</span>
        {node.code && (
          <span className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground sm:inline">
            {node.code}
          </span>
        )}
        <span className="hidden text-xs text-muted-foreground sm:block">{typeLabel}</span>
        {node.memberCount > 0 && (
          <span
            className="hidden items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground sm:flex"
            title={`${node.memberCount} гишүүн${node.managerCount > 0 ? `, ${node.managerCount} менежер` : ""}`}
          >
            <Users className="h-3 w-3" />
            {node.memberCount}
          </span>
        )}
        <StatusBadge
          variant={node.isActive ? "success" : "neutral"}
          label={node.isActive ? "Идэвхтэй" : "Идэвхгүй"}
          className="hidden sm:inline-flex"
        />

        {/* Actions: always visible on phones (no hover); desktop shows them on hover / keyboard focus. Reordering is desktop-only. */}
        <div className="ml-2 flex shrink-0 items-center gap-1 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 pointer-coarse:opacity-100">
          {canMove && (
            <>
              <button
                type="button"
                onClick={() => handleMove("up")}
                disabled={isPending || isFirst}
                className="hidden h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 sm:flex"
                title="Дээш зөөх"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMove("down")}
                disabled={isPending || isLast}
                className="hidden h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 sm:flex"
                title="Доош зөөх"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <Link
            href={`/units/new?parent=${node.id}&org=${orgId}`}
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Дэд нэгж нэмэх"
          >
            <Plus className="h-3.5 w-3.5" />
          </Link>
          <Link
            href={`/units/${node.id}/edit?org=${orgId}`}
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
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
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-danger-emphasis disabled:opacity-50"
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
          {node.children.map((child, idx) => (
            <OrgUnitNode
              key={child.id}
              node={child}
              depth={depth + 1}
              isFirst={idx === 0}
              isLast={idx === node.children.length - 1}
              canDelete={canDelete}
              orgId={orgId}
              unitTypes={unitTypes}
            />
          ))}
        </ul>
      )}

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
