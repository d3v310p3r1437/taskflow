"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ListTree, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, EmptyState } from "@/components/shared";
import { formatDate } from "@/lib/utils/format";
import { deletePlanItem, setPlanStatus, type PlanDetail, type PlanItemNode } from "@/server/actions/plans";
import { ItemDialog, PlanDialog } from "./PlanDialogs";
import { ItemStatusBadge, PctBar, PlanStatusBadge, ReportStatusBadge, formatTarget } from "./plan-ui";

type ItemEdit = { editing?: PlanItemNode; parentId?: string | null };

export function PlanDetailView({ plan, users, units, canOrgLevel }: {
  plan: PlanDetail; users: { id: string; name: string }[]; units: { id: string; name: string }[]; canOrgLevel: boolean;
}) {
  const router = useRouter();
  const [editPlan, setEditPlan] = useState(false);
  const [itemEdit, setItemEdit] = useState<ItemEdit | null>(null);
  const [confirm, setConfirm] = useState<"active" | "closed" | null>(null);
  const [deleting, setDeleting] = useState<PlanItemNode | null>(null);
  const editable = plan.canManage && plan.status !== "closed";
  // Adding to an active weighted plan would break the 100% sums (the server refuses it too).
  const canAdd = editable && !(plan.status === "active" && plan.usesWeighting);
  const refresh = () => router.refresh();

  const children = (parentId: string | null) => plan.items.filter((i) => i.parentId === parentId);
  const problemFor = (parentId: string | null) => plan.weightProblems.find((p) => p.parentId === parentId);

  async function changeStatus(to: "active" | "closed") {
    const r = await setPlanStatus(plan.id, to);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(to === "active" ? "Төлөвлөгөө идэвхжлээ." : "Төлөвлөгөө хаагдлаа.");
    refresh();
  }

  async function removeItem(item: PlanItemNode) {
    const r = await deletePlanItem(item.id);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Зорилт устгагдлаа.");
    refresh();
  }

  function renderItems(parentId: string | null, depth: number): React.ReactNode {
    const list = children(parentId);
    if (list.length === 0) return null;
    const problem = problemFor(parentId);
    return (
      <ul className={depth > 0 ? "ml-4 space-y-2 border-l border-border pl-3 sm:ml-6" : "space-y-2"}>
        {problem && (
          <li className="flex items-center gap-2 text-xs text-warning-emphasis">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden />Энэ түвшний жингийн нийлбэр {problem.sum}% (100 байх ёстой)
          </li>
        )}
        {list.map((i) => (
          <li key={i.id}>
            <div className="rounded-lg border border-border bg-card p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-medium">
                    {i.title}
                    {plan.usesWeighting && <span className="ml-2 text-xs font-normal text-muted-foreground">жин {i.weight}%</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {i.ownerName ?? <span className="text-warning-emphasis">Хариуцагчгүй</span>}
                    {i.collaborators.length > 0 && ` · хамтрагч: ${i.collaborators.map((c) => c.name).join(", ")}`}
                    {i.dueDate && ` · ${formatDate(i.dueDate)}`}
                  </p>
                  {(i.targetDescription || i.targetValue != null) && (
                    <p className="text-sm text-muted-foreground">{[i.targetDescription, formatTarget(i.targetValue, i.unitOfMeasure)].filter(Boolean).join(" — ")}</p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div className="flex items-center gap-2">
                    {i.openStatus && <ReportStatusBadge status={i.openStatus} />}
                    <ItemStatusBadge status={i.status} />
                  </div>
                  <PctBar pct={i.approvedPct} />
                </div>
              </div>
              {editable && (
                <div className="mt-2 flex flex-wrap justify-end gap-1">
                  {canAdd && <Button size="sm" variant="ghost" onClick={() => setItemEdit({ parentId: i.id })}><Plus className="mr-1 h-3.5 w-3.5" />Дэд зорилт</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setItemEdit({ editing: i })}><Pencil className="mr-1 h-3.5 w-3.5" />Засах</Button>
                  {plan.status === "draft" && (
                    <Button size="sm" variant="ghost" className="text-danger-emphasis" onClick={() => setDeleting(i)}><Trash2 className="mr-1 h-3.5 w-3.5" />Устгах</Button>
                  )}
                </div>
              )}
            </div>
            {renderItems(i.id, depth + 1)}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4">
        <PlanStatusBadge status={plan.status} />
        <span className="text-sm text-muted-foreground">
          {plan.periodLabel} ({formatDate(plan.startDate)} – {formatDate(plan.endDate)}) · {plan.unitName ?? "Байгууллага"}
          {plan.usesWeighting && " · жинтэй"}
        </span>
        {plan.canManage && (
          <div className="ml-auto flex flex-wrap gap-2">
            {plan.status !== "closed" && <Button size="sm" variant="outline" onClick={() => setEditPlan(true)}><Pencil className="mr-1 h-3.5 w-3.5" />Засах</Button>}
            {plan.status === "draft" && <Button size="sm" onClick={() => setConfirm("active")}>Идэвхжүүлэх</Button>}
            {plan.status === "active" && <Button size="sm" variant="outline" onClick={() => setConfirm("closed")}>Хаах</Button>}
          </div>
        )}
      </div>
      {plan.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{plan.description}</p>}

      <section className="space-y-3" aria-label="Зорилтууд">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Зорилтууд</h2>
          {canAdd && <Button size="sm" onClick={() => setItemEdit({ parentId: null })}><Plus className="mr-1 h-4 w-4" />Зорилт нэмэх</Button>}
        </div>
        {plan.items.length === 0
          ? <EmptyState icon={ListTree} title="Зорилт алга" description={editable ? "Зорилт нэмж хариуцагч онооно уу." : undefined} />
          : renderItems(null, 0)}
      </section>

      {editPlan && (
        <PlanDialog editing={plan} units={units} canOrgLevel={canOrgLevel}
          onClose={() => setEditPlan(false)} onSaved={() => { setEditPlan(false); refresh(); }} />
      )}
      {itemEdit && (
        <ItemDialog plan={plan} editing={itemEdit.editing} parentId={itemEdit.parentId} users={users}
          onClose={() => setItemEdit(null)} onSaved={() => { setItemEdit(null); refresh(); }} />
      )}
      <ConfirmDialog
        open={confirm != null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === "active" ? "Төлөвлөгөөг идэвхжүүлэх үү?" : "Төлөвлөгөөг хаах уу?"}
        description={confirm === "active"
          ? "Хариуцагч, хамтрагчдад мэдэгдэл очиж, биелэлт бичих боломжтой болно. Буцааж ноорог болгохгүй."
          : "Хаасны дараа биелэлт илгээх, засах боломжгүй. Буцааж нээхгүй."}
        confirmLabel={confirm === "active" ? "Идэвхжүүлэх" : "Хаах"}
        onConfirm={async () => { const to = confirm!; setConfirm(null); await changeStatus(to); }}
      />
      <ConfirmDialog
        open={deleting != null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Зорилт устгах уу?"
        description={deleting ? `"${deleting.title}" болон түүний дэд зорилтууд устна.` : undefined}
        variant="destructive"
        onConfirm={async () => { const d = deleting!; setDeleting(null); await removeItem(d); }}
      />
    </div>
  );
}
