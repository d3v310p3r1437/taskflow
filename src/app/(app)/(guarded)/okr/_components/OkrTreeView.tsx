"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight, ChevronDown, Pencil, Plus, Trash2, Ban, CheckCircle2, RotateCcw,
  TrendingUp, History, Target, Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ConfirmDialog } from "@/components/shared";
import { OKR_LEVEL_LABELS, type OkrLevel } from "@/db/schema/okr";
import {
  deleteObjective, setObjectiveStatus, deleteKeyResult,
  type OkrObjectiveNode, type OkrKrNode, type AlignmentOption,
} from "@/server/actions/okr";
import {
  ProgressBar, LevelIcon, ObjectiveStatusBadge, formatKrValue,
} from "./okr-ui";
import {
  ObjectiveDialog, KeyResultDialog, CheckinDialog, CheckinHistoryDialog,
} from "./OkrDialogs";

type DialogState =
  | { kind: "obj-new"; level?: OkrLevel; parentId?: string; fixed?: OkrLevel }
  | { kind: "obj-edit"; node: OkrObjectiveNode }
  | { kind: "kr-new"; objectiveId: string }
  | { kind: "kr-edit"; kr: OkrKrNode }
  | { kind: "checkin"; kr: OkrKrNode }
  | { kind: "history"; kr: OkrKrNode }
  | null;

type ConfirmState =
  | { kind: "delete-obj"; node: OkrObjectiveNode }
  | { kind: "cancel-obj"; node: OkrObjectiveNode }
  | { kind: "delete-kr"; kr: OkrKrNode }
  | null;

function nextLevel(level: OkrLevel): OkrLevel {
  return level === "org" ? "unit" : "user";
}

export function OkrTreeView({
  roots, cycleId, cycleStatus, unitOptions, hasManage, showAddRoot,
  newObjectiveLevel, alignmentOverride,
}: {
  roots: OkrObjectiveNode[];
  cycleId: string;
  cycleStatus: string;
  unitOptions: { id: string; name: string }[];
  hasManage: boolean;
  showAddRoot: boolean;
  newObjectiveLevel?: OkrLevel;              // тохируулбал root зорилгыг энэ түвшинд түгжинэ (/okr/my → "user")
  alignmentOverride?: AlignmentOption[];     // roots-оос гадуур align сонголт (/okr/my)
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [, startTr] = useTransition();

  const closed = cycleStatus === "closed";
  const canAddRoot = showAddRoot && (hasManage || newObjectiveLevel === "user") && !closed;

  // Align сонголтууд — модны идэвхтэй, ажилтны бус зорилгууд (эсвэл override)
  const alignment = useMemo<AlignmentOption[]>(() => {
    if (alignmentOverride) return alignmentOverride;
    const out: AlignmentOption[] = [];
    const walk = (n: OkrObjectiveNode) => {
      if (n.level !== "user" && n.status === "active") {
        out.push({ id: n.id, title: n.title, level: n.level, label: n.level === "org" ? "Байгууллага" : (n.ownerUnitName ?? "Нэгж") });
      }
      n.children.forEach(walk);
    };
    roots.forEach(walk);
    return out;
  }, [roots, alignmentOverride]);

  function refresh() { router.refresh(); }

  function runStatus(node: OkrObjectiveNode, status: "active" | "achieved" | "cancelled") {
    startTr(async () => { await setObjectiveStatus(node.id, { status }); router.refresh(); });
  }

  async function confirmAction() {
    if (!confirm) return;
    if (confirm.kind === "delete-obj") await deleteObjective(confirm.node.id);
    else if (confirm.kind === "cancel-obj") await setObjectiveStatus(confirm.node.id, { status: "cancelled" });
    else if (confirm.kind === "delete-kr") await deleteKeyResult(confirm.kr.id);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {canAddRoot && (
        <div className="flex justify-end">
          <Button onClick={() => setDialog({ kind: "obj-new", fixed: newObjectiveLevel })}>
            <Plus className="h-4 w-4 mr-2" /> Шинэ зорилго
          </Button>
        </div>
      )}

      {roots.length === 0 ? (
        <EmptyState
          icon={Target}
          title="Зорилго алга"
          description={canAddRoot ? "Эхний зорилгоо нэмнэ үү." : "Энэ мөчлөгт зорилго бүртгэгдээгүй байна."}
          action={canAddRoot ? { label: "Зорилго нэмэх", onClick: () => setDialog({ kind: "obj-new", fixed: newObjectiveLevel }) } : undefined}
        />
      ) : (
        <ul className="space-y-2">
          {roots.map((node) => (
            <ObjectiveNodeView
              key={node.id}
              node={node}
              depth={0}
              closed={closed}
              onEdit={(n) => setDialog({ kind: "obj-edit", node: n })}
              onAddChild={(n) => setDialog({ kind: "obj-new", level: nextLevel(n.level), parentId: n.id })}
              onAddKr={(objectiveId) => setDialog({ kind: "kr-new", objectiveId })}
              onStatus={runStatus}
              onDeleteObj={(n) => setConfirm({ kind: "delete-obj", node: n })}
              onCancelObj={(n) => setConfirm({ kind: "cancel-obj", node: n })}
              onCheckin={(kr) => setDialog({ kind: "checkin", kr })}
              onEditKr={(kr) => setDialog({ kind: "kr-edit", kr })}
              onHistory={(kr) => setDialog({ kind: "history", kr })}
              onDeleteKr={(kr) => setConfirm({ kind: "delete-kr", kr })}
            />
          ))}
        </ul>
      )}

      {/* Dialogs */}
      {dialog?.kind === "obj-new" && (
        <ObjectiveDialog
          cycleId={cycleId}
          fixedLevel={dialog.fixed}
          initialLevel={dialog.level}
          initialParentId={dialog.parentId}
          unitOptions={unitOptions}
          alignmentOptions={alignment}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); refresh(); }}
        />
      )}
      {dialog?.kind === "obj-edit" && (
        <ObjectiveDialog
          cycleId={cycleId}
          editing={dialog.node}
          unitOptions={unitOptions}
          alignmentOptions={alignment}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); refresh(); }}
        />
      )}
      {dialog?.kind === "kr-new" && (
        <KeyResultDialog
          objectiveId={dialog.objectiveId}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); refresh(); }}
        />
      )}
      {dialog?.kind === "kr-edit" && (
        <KeyResultDialog
          objectiveId=""
          editing={dialog.kr}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); refresh(); }}
        />
      )}
      {dialog?.kind === "checkin" && (
        <CheckinDialog
          kr={dialog.kr}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); refresh(); }}
        />
      )}
      {dialog?.kind === "history" && (
        <CheckinHistoryDialog kr={dialog.kr} onClose={() => setDialog(null)} />
      )}

      {/* Confirms */}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={
          confirm?.kind === "cancel-obj" ? "Зорилго цуцлах уу?"
          : confirm?.kind === "delete-kr" ? "Гол үр дүн устгах уу?"
          : "Зорилго устгах уу?"
        }
        description={
          confirm?.kind === "cancel-obj"
            ? "Ахицын түүхтэй тул устгахгүй, зөвхөн цуцлагдсан төлөвт шилжинэ. Түүх хадгалагдана."
            : confirm?.kind === "delete-kr"
            ? "Энэ гол үр дүн болон түүний ахицын түүхийг бүрмөсөн устгана."
            : "Энэ зорилгыг бүрмөсөн устгана. Буцаах боломжгүй."
        }
        confirmLabel={confirm?.kind === "cancel-obj" ? "Цуцлах" : "Устгах"}
        variant="destructive"
        onConfirm={confirmAction}
      />
    </div>
  );
}

// ── Нэг зорилгын зангилаа (рекурс) ─────────────────────────────
function ObjectiveNodeView({
  node, depth, closed,
  onEdit, onAddChild, onAddKr, onStatus, onDeleteObj, onCancelObj,
  onCheckin, onEditKr, onHistory, onDeleteKr,
}: {
  node: OkrObjectiveNode;
  depth: number;
  closed: boolean;
  onEdit: (n: OkrObjectiveNode) => void;
  onAddChild: (n: OkrObjectiveNode) => void;
  onAddKr: (objectiveId: string) => void;
  onStatus: (n: OkrObjectiveNode, status: "active" | "achieved" | "cancelled") => void;
  onDeleteObj: (n: OkrObjectiveNode) => void;
  onCancelObj: (n: OkrObjectiveNode) => void;
  onCheckin: (kr: OkrKrNode) => void;
  onEditKr: (kr: OkrKrNode) => void;
  onHistory: (kr: OkrKrNode) => void;
  onDeleteKr: (kr: OkrKrNode) => void;
}) {
  const [open, setOpen] = useState(depth < 2);
  const hasKids = node.children.length > 0 || node.keyResults.length > 0;
  const cancelled = node.status === "cancelled";
  const hasChildren = node.children.length > 0;
  const hasCheckins = node.keyResults.some((k) => k.checkinCount > 0);
  const canEdit = node.canManage && !closed;

  const ownerLabel =
    node.level === "org" ? "Байгууллага"
    : node.level === "unit" ? (node.ownerUnitName ?? "Нэгж")
    : (node.ownerName ?? "Ажилтан");

  return (
    <li>
      <div
        className={`rounded-xl border border-border bg-card px-3 py-2.5 ${cancelled ? "opacity-60" : ""}`}
        style={{ marginLeft: depth * 20, boxShadow: "var(--shadow-sm)" }}
      >
        <div className="flex items-start gap-2">
          <button
            onClick={() => setOpen((v) => !v)}
            className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
            aria-label={open ? "Хумих" : "Дэлгэх"}
          >
            {hasKids ? (open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />) : <span className="inline-block w-4" />}
          </button>

          <LevelIcon level={node.level} className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">{OKR_LEVEL_LABELS[node.level]}: {ownerLabel}</span>
              {node.status !== "active" && <ObjectiveStatusBadge status={node.status} />}
            </div>
            <p className="font-medium text-foreground">{node.title}</p>
            {node.description && <p className="mt-0.5 text-sm text-muted-foreground">{node.description}</p>}
            <ProgressBar value={node.progress} className="mt-2 max-w-md" />
          </div>

          {node.canManage && (
            <div className="flex shrink-0 items-center gap-0.5">
              {canEdit && (
                <>
                  <IconBtn title="Засах" onClick={() => onEdit(node)}><Pencil className="h-3.5 w-3.5" /></IconBtn>
                  <IconBtn title="Гол үр дүн нэмэх" onClick={() => onAddKr(node.id)}><Plus className="h-3.5 w-3.5" /></IconBtn>
                  {node.level !== "user" && (
                    <IconBtn title="Дэд зорилго" onClick={() => onAddChild(node)}><Target className="h-3.5 w-3.5" /></IconBtn>
                  )}
                  {node.status === "active" && (
                    <IconBtn title="Биелсэн болгох" onClick={() => onStatus(node, "achieved")}><CheckCircle2 className="h-3.5 w-3.5" /></IconBtn>
                  )}
                  {node.status !== "active" && (
                    <IconBtn title="Сэргээх" onClick={() => onStatus(node, "active")}><RotateCcw className="h-3.5 w-3.5" /></IconBtn>
                  )}
                  {hasChildren ? (
                    <IconBtn title="Дэд зорилготой тул устгах боломжгүй" disabled><Trash2 className="h-3.5 w-3.5" /></IconBtn>
                  ) : hasCheckins ? (
                    <IconBtn title="Цуцлах (ахицын түүхтэй)" onClick={() => onCancelObj(node)}><Ban className="h-3.5 w-3.5" /></IconBtn>
                  ) : (
                    <IconBtn title="Устгах" danger onClick={() => onDeleteObj(node)}><Trash2 className="h-3.5 w-3.5" /></IconBtn>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* KR жагсаалт */}
        {open && node.keyResults.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
            {node.keyResults.map((kr) => {
              const isAuto = kr.source === "auto";
              return (
              <li key={kr.id} className="flex items-center gap-3 pl-6">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      {isAuto && (
                        <span
                          className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-400"
                          title={kr.autoLabel ? `Автомат: ${kr.autoLabel}` : "Автомат"}
                        >
                          <Zap className="h-2.5 w-2.5" /> Авто
                        </span>
                      )}
                      <span className="truncate text-sm text-foreground">{kr.title}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {kr.hasValue ? formatKrValue(kr.currentValue, kr.unit) : "—"} / {formatKrValue(kr.targetValue, kr.unit)}
                    </span>
                  </div>
                  <ProgressBar value={kr.progress} className="mt-1" />
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {/* Гар KR-д л ахицын түүх утгатай */}
                  {!isAuto && (
                    <IconBtn title="Ахицын түүх" onClick={() => onHistory(kr)}><History className="h-3.5 w-3.5" /></IconBtn>
                  )}
                  {canEdit && (
                    <>
                      {/* Авто KR — ахиц системээс тооцогдоно, гараар шинэчлэх товч харагдахгүй */}
                      {!isAuto && (
                        <IconBtn title="Ахиц шинэчлэх" onClick={() => onCheckin(kr)}><TrendingUp className="h-3.5 w-3.5" /></IconBtn>
                      )}
                      <IconBtn title="Засах" onClick={() => onEditKr(kr)}><Pencil className="h-3.5 w-3.5" /></IconBtn>
                      <IconBtn title="Устгах" danger onClick={() => onDeleteKr(kr)}><Trash2 className="h-3.5 w-3.5" /></IconBtn>
                    </>
                  )}
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Дэд зорилгууд */}
      {open && node.children.length > 0 && (
        <ul className="mt-2 space-y-2">
          {node.children.map((child) => (
            <ObjectiveNodeView
              key={child.id}
              node={child}
              depth={depth + 1}
              closed={closed}
              onEdit={onEdit}
              onAddChild={onAddChild}
              onAddKr={onAddKr}
              onStatus={onStatus}
              onDeleteObj={onDeleteObj}
              onCancelObj={onCancelObj}
              onCheckin={onCheckin}
              onEditKr={onEditKr}
              onHistory={onHistory}
              onDeleteKr={onDeleteKr}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function IconBtn({
  title, onClick, children, danger, disabled,
}: {
  title: string;
  onClick?: () => void;
  children: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-md p-1.5 transition-colors disabled:opacity-40 ${
        danger ? "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
               : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
