"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Plus,
  Pencil,
  Trash2,
  Target,
  User,
  Users,
  ClipboardCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Star,
} from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { toast } from "sonner";
import { StatusBadge, ConfirmDialog } from "@/components/shared";
import { deletePlanItem, movePlanItem, type PlanItemRow } from "@/server/actions/plan-items";
import type { FulfillmentRow } from "@/server/actions/fulfillments";
import type { EvaluationPair } from "@/server/actions/evaluations";
import { PlanItemForm } from "./PlanItemForm";
import { FulfillmentDialog } from "./FulfillmentDialog";

export interface PlanItemTreeNode extends PlanItemRow {
  children: PlanItemTreeNode[];
}

interface OrgUser { id: string; name: string; avatarUrl: string | null }

interface PlanItemNodeProps {
  node: PlanItemTreeNode;
  depth: number;
  isFirst: boolean;
  isLast: boolean;
  planId: string;
  usesWeighting: boolean;
  planStatus: "draft" | "active" | "closed";
  allItems: PlanItemRow[];
  orgUsers: OrgUser[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canFulfill: boolean;
  canApprove: boolean;
  canEvaluate: boolean;
  canFinalize: boolean;
  currentUserId: string;
  fulfillmentMap: Map<string, FulfillmentRow>;
  evaluationMap: Map<string, EvaluationPair>;
  planEndDate?: string | null;
}

const ITEM_STATUS_MAP: Record<string, { variant: "neutral" | "info" | "success"; label: string }> = {
  not_started: { variant: "neutral",  label: "Эхлээгүй" },
  in_progress: { variant: "info",     label: "Явагдаж байна" },
  done:        { variant: "success",  label: "Дууссан" },
};

const FULFILLMENT_STATUS_ICON = {
  draft:     { icon: AlertCircle,  className: "text-muted-foreground" },
  submitted: { icon: Clock,        className: "text-yellow-500" },
  approved:  { icon: CheckCircle2, className: "text-green-500" },
  rejected:  { icon: XCircle,      className: "text-destructive" },
};

export function PlanItemNode({
  node, depth, isFirst, isLast, planId, usesWeighting, planStatus,
  allItems, orgUsers, canCreate, canUpdate, canDelete,
  canFulfill, canApprove, canEvaluate, canFinalize,
  currentUserId, fulfillmentMap, evaluationMap, planEndDate,
}: PlanItemNodeProps) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(depth < 2);
  const [isPending, startTransition] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [fulfillOpen, setFulfillOpen] = useState(false);

  function handleMove(direction: "up" | "down") {
    startTransition(async () => {
      await movePlanItem(node.id, direction);
      router.refresh();
    });
  }

  const hasChildren = node.children.length > 0;
  const statusInfo = ITEM_STATUS_MAP[node.status] ?? ITEM_STATUS_MAP.not_started;
  const isClosed = planStatus === "closed";

  const fulfillment = fulfillmentMap.get(node.id) ?? null;
  const evalPair = evaluationMap.get(node.id) ?? { self: null, manager: null };
  const { self: selfEval, manager: managerEval } = evalPair;
  const fStatusInfo = fulfillment ? FULFILLMENT_STATUS_ICON[fulfillment.status] : null;

  const showFulfillBtn = planStatus !== "draft" && (canFulfill || canApprove || canEvaluate);

  function handleDelete() {
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await deletePlanItem(node.id);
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
        className="group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/50"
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
          {expanded
            ? <ChevronDown className="h-3.5 w-3.5" />
            : <ChevronRight className="h-3.5 w-3.5" />
          }
        </button>

        <Target className="h-4 w-4 shrink-0 text-muted-foreground" />

        {/* Title + baseline→target preview */}
        <span className="flex-1 min-w-0">
          <span className="block font-medium text-foreground truncate">{node.title}</span>
          {(node.baseline || node.targetDescription) && (
            <span className="block truncate text-xs text-muted-foreground">
              {node.baseline
                ? `${node.baseline.slice(0, 40)}${node.baseline.length > 40 ? "…" : ""}`
                : "—"}
              {" → "}
              {node.targetDescription
                ? `${node.targetDescription.slice(0, 40)}${node.targetDescription.length > 40 ? "…" : ""}`
                : "—"}
            </span>
          )}
        </span>

        {/* Target value */}
        {node.targetValue && (
          <span className="hidden sm:inline rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
            {parseFloat(node.targetValue).toLocaleString("mn-MN")}
            {node.unitOfMeasure ? ` ${node.unitOfMeasure}` : ""}
          </span>
        )}

        {/* Weight */}
        {usesWeighting && (
          <span className="hidden sm:inline rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
            {parseFloat(node.weight).toFixed(1)}%
          </span>
        )}

        {/* Owner + Collaborators */}
        {(node.ownerName || node.collaborators.length > 0) && (
          <span
            className="hidden items-center gap-1 text-xs text-muted-foreground md:flex"
            title={
              node.collaborators.length > 0
                ? `Хамтран хариуцагч: ${node.collaborators.map((c) => c.name ?? "").join(", ")}`
                : undefined
            }
          >
            {node.ownerName ? (
              <>
                {node.ownerAvatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={node.ownerAvatar}
                    alt={node.ownerName}
                    className="h-4 w-4 rounded-full object-cover"
                  />
                ) : (
                  <User className="h-3.5 w-3.5" />
                )}
                <span className="max-w-[80px] truncate">{node.ownerName}</span>
              </>
            ) : (
              <Users className="h-3.5 w-3.5" />
            )}
            {node.collaborators.length > 0 && (
              <span className="font-medium text-muted-foreground">
                +{node.collaborators.length}
              </span>
            )}
          </span>
        )}

        {/* Due date */}
        {node.dueDate && (
          <span className="hidden text-xs text-muted-foreground sm:block">
            {formatDate(node.dueDate)}
          </span>
        )}

        {/* Fulfillment badge */}
        {fulfillment && fStatusInfo && (
          <button
            type="button"
            onClick={() => setFulfillOpen(true)}
            className={cn(
              "hidden sm:inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors hover:bg-muted",
              fStatusInfo.className
            )}
            title={`Биелэлт: ${parseFloat(fulfillment.percentage).toFixed(1)}%`}
          >
            <fStatusInfo.icon className="h-3.5 w-3.5" />
            <span className="font-medium">{parseFloat(fulfillment.percentage).toFixed(0)}%</span>
          </button>
        )}

        {/* Self evaluation badge */}
        {selfEval && (
          <button
            type="button"
            onClick={() => setFulfillOpen(true)}
            className={cn(
              "hidden sm:inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors hover:bg-muted",
              selfEval.status === "final" ? "text-primary" : "text-muted-foreground"
            )}
            title={`Өөрийн үнэлгээ: ${parseFloat(selfEval.scorePercentage).toFixed(1)}%`}
          >
            <User className="h-3 w-3" />
            <span className="font-medium">Ө:{parseFloat(selfEval.scorePercentage).toFixed(0)}%</span>
          </button>
        )}

        {/* Manager evaluation badge */}
        {managerEval && (
          <button
            type="button"
            onClick={() => setFulfillOpen(true)}
            className={cn(
              "hidden sm:inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors hover:bg-muted",
              managerEval.status === "final" ? "text-primary" : "text-muted-foreground"
            )}
            title={`Удирдлагын үнэлгээ: ${parseFloat(managerEval.scorePercentage).toFixed(1)}%`}
          >
            <Star className={cn("h-3.5 w-3.5", managerEval.status === "final" && "fill-current")} />
            <span className="font-medium">У:{parseFloat(managerEval.scorePercentage).toFixed(0)}%</span>
          </button>
        )}

        {/* Item status */}
        <StatusBadge
          variant={statusInfo.variant}
          label={statusInfo.label}
          className="hidden sm:inline-flex"
        />

        {/* Hover actions */}
        <div className={cn(
          "ml-2 flex items-center gap-1 transition-opacity",
          isPending ? "opacity-50" : "opacity-0 group-hover:opacity-100"
        )}>
          {!isClosed && canUpdate && (
            <>
              <button
                type="button"
                onClick={() => handleMove("up")}
                disabled={isPending || isFirst}
                className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                title="Дээш зөөх"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleMove("down")}
                disabled={isPending || isLast}
                className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                title="Доош зөөх"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {showFulfillBtn && (
            <button
              type="button"
              onClick={() => setFulfillOpen(true)}
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Биелэлт / Үнэлгээ"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
            </button>
          )}
          {!isClosed && (
            <>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setAddOpen(true)}
                  className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                  title="Дэд зорилт нэмэх"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              )}
              {canUpdate && (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                  title="Засах"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  disabled={isPending}
                  className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                  title="Устгах"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Children */}
      {hasChildren && expanded && (
        <ul>
          {node.children.map((child, idx) => (
            <PlanItemNode
              key={child.id}
              node={child}
              depth={depth + 1}
              isFirst={idx === 0}
              isLast={idx === node.children.length - 1}
              planId={planId}
              usesWeighting={usesWeighting}
              planStatus={planStatus}
              allItems={allItems}
              orgUsers={orgUsers}
              canCreate={canCreate}
              canUpdate={canUpdate}
              canDelete={canDelete}
              canFulfill={canFulfill}
              canApprove={canApprove}
              canEvaluate={canEvaluate}
              canFinalize={canFinalize}
              currentUserId={currentUserId}
              fulfillmentMap={fulfillmentMap}
              evaluationMap={evaluationMap}
              planEndDate={planEndDate}
            />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Зорилт устгах уу?"
        description={`"${node.title}" зорилтыг бүрмөсөн устгах гэж байна. Энэ үйлдлийг буцааж болохгүй.`}
        onConfirm={handleDelete}
        variant="destructive"
        confirmLabel="Устгах"
      />

      <PlanItemForm
        open={addOpen}
        onOpenChange={setAddOpen}
        planId={planId}
        usesWeighting={usesWeighting}
        planStatus={planStatus}
        allItems={allItems}
        presetParentId={node.id}
        orgUsers={orgUsers}
        planEndDate={planEndDate}
      />

      <PlanItemForm
        open={editOpen}
        onOpenChange={setEditOpen}
        planId={planId}
        usesWeighting={usesWeighting}
        planStatus={planStatus}
        allItems={allItems}
        editItem={node}
        orgUsers={orgUsers}
      />

      {showFulfillBtn && (
        <FulfillmentDialog
          open={fulfillOpen}
          onOpenChange={setFulfillOpen}
          planItem={node}
          fulfillment={fulfillment}
          selfEvaluation={selfEval}
          managerEvaluation={managerEval}
          currentUserId={currentUserId}
          canApprove={canApprove}
          canEvaluate={canEvaluate}
          canFinalize={canFinalize}
          planStatus={planStatus}
        />
      )}
    </li>
  );
}
