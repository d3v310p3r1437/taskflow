"use client";

import { useMemo, useState } from "react";
import { Target, Plus } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { WeightSummary } from "./WeightSummary";
import { PlanItemNode, type PlanItemTreeNode } from "./PlanItemNode";
import { PlanItemForm } from "./PlanItemForm";
import type { PlanItemRow } from "@/server/actions/plan-items";
import type { FulfillmentRow } from "@/server/actions/fulfillments";
import type { EvaluationPair } from "@/server/actions/evaluations";

interface OrgUser { id: string; name: string; avatarUrl: string | null }

interface PlanItemTreeProps {
  items: PlanItemRow[];
  planId: string;
  usesWeighting: boolean;
  planStatus: "draft" | "active" | "closed";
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

function buildTree(items: PlanItemRow[], parentId: string | null = null): PlanItemTreeNode[] {
  return items
    .filter((i) => i.parentId === parentId)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.title.localeCompare(b.title, "mn"))
    .map((i) => ({ ...i, children: buildTree(items, i.id) }));
}

export function PlanItemTree({
  items, planId, usesWeighting, planStatus, orgUsers,
  canCreate, canUpdate, canDelete,
  canFulfill, canApprove, canEvaluate, canFinalize,
  currentUserId, fulfillmentMap, evaluationMap, planEndDate,
}: PlanItemTreeProps) {
  const [addRootOpen, setAddRootOpen] = useState(false);
  const tree = useMemo(() => buildTree(items), [items]);

  const itemTitleMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of items) map[item.id] = item.title;
    return map;
  }, [items]);

  const isClosed = planStatus === "closed";

  if (tree.length === 0) {
    return (
      <>
        <EmptyState
          icon={Target}
          title="Зорилт байхгүй байна"
          description={isClosed ? "Хаагдсан төлөвлөгөөнд зорилт нэмэх боломжгүй." : "Эхний зорилтыг нэмж эхлэнэ үү."}
          action={
            !isClosed && canCreate
              ? { label: "Зорилт нэмэх", onClick: () => setAddRootOpen(true) }
              : undefined
          }
        />
        <PlanItemForm
          open={addRootOpen}
          onOpenChange={setAddRootOpen}
          planId={planId}
          usesWeighting={usesWeighting}
          planStatus={planStatus}
          allItems={items}
          orgUsers={orgUsers}
          planEndDate={planEndDate}
        />
      </>
    );
  }

  return (
    <div className="space-y-3">
      {usesWeighting && (
        <WeightSummary items={items} itemTitleMap={itemTitleMap} />
      )}

      <div className="rounded-lg border border-border bg-card">
        {!isClosed && canCreate && (
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-xs text-muted-foreground">{items.length} зорилт</span>
            <button
              type="button"
              onClick={() => setAddRootOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Нэмэх
            </button>
          </div>
        )}
        {(isClosed || !canCreate) && items.length > 0 && (
          <div className="border-b border-border px-3 py-2">
            <span className="text-xs text-muted-foreground">{items.length} зорилт</span>
          </div>
        )}
        <ul className="p-2">
          {tree.map((node, idx) => (
            <PlanItemNode
              key={node.id}
              node={node}
              depth={0}
              isFirst={idx === 0}
              isLast={idx === tree.length - 1}
              planId={planId}
              usesWeighting={usesWeighting}
              planStatus={planStatus}
              allItems={items}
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
      </div>

      <PlanItemForm
        open={addRootOpen}
        onOpenChange={setAddRootOpen}
        planId={planId}
        usesWeighting={usesWeighting}
        planStatus={planStatus}
        allItems={items}
        orgUsers={orgUsers}
        planEndDate={planEndDate}
      />
    </div>
  );
}
