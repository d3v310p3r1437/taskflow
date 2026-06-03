"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Loader2, Users } from "lucide-react";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { planItemFormSchema, type PlanItemFormValues } from "@/lib/validators/plan-items";
import { createPlanItem, updatePlanItem, type PlanItemRow } from "@/server/actions/plan-items";

interface OrgUser { id: string; name: string; avatarUrl: string | null }

interface PlanItemFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planId: string;
  usesWeighting: boolean;
  planStatus: "draft" | "active" | "closed";
  /** All items in the plan — for the parentId select & circular-ref exclusion */
  allItems: PlanItemRow[];
  /** Pre-selected parentId when clicking "add child" on a node */
  presetParentId?: string | null;
  /** When editing, the item to pre-fill */
  editItem?: PlanItemRow;
  orgUsers: OrgUser[];
  /** Default due date for new items — plan's end_date */
  planEndDate?: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  not_started: "Эхлээгүй",
  in_progress: "Явагдаж байна",
  done:        "Дууссан",
};

/** Returns all descendant ids of a given item from a flat list. */
function getDescendantIds(items: PlanItemRow[], itemId: string): Set<string> {
  const result = new Set<string>();
  const queue = [itemId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const i of items) {
      if (i.parentId === cur) {
        result.add(i.id);
        queue.push(i.id);
      }
    }
  }
  return result;
}

export function PlanItemForm({
  open,
  onOpenChange,
  planId,
  usesWeighting,
  planStatus,
  allItems,
  presetParentId,
  editItem,
  orgUsers,
  planEndDate,
}: PlanItemFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const isEdit = !!editItem;
  const isClosed = planStatus === "closed";

  const parentOptions = allItems.filter((item) => {
    if (!editItem) return true;
    if (item.id === editItem.id) return false;
    const descendants = getDescendantIds(allItems, editItem.id);
    return !descendants.has(item.id);
  });

  const form = useForm<PlanItemFormValues>({
    resolver: zodResolver(planItemFormSchema) as Resolver<PlanItemFormValues>,
    defaultValues: {
      title:             editItem?.title ?? "",
      description:       editItem?.description ?? "",
      baseline:          editItem?.baseline ?? "",
      targetDescription: editItem?.targetDescription ?? "",
      targetValue:       editItem?.targetValue !== null && editItem?.targetValue !== undefined
                           ? parseFloat(editItem.targetValue)
                           : null,
      unitOfMeasure:     editItem?.unitOfMeasure ?? "",
      weight:            editItem ? parseFloat(editItem.weight ?? "0") : 0,
      orderIndex:        editItem?.orderIndex ?? 0,
      parentId:          editItem?.parentId ?? presetParentId ?? null,
      ownerId:           editItem?.ownerId ?? null,
      collaboratorIds:   editItem?.collaborators?.map((c) => c.id) ?? [],
      dueDate:           editItem?.dueDate ?? planEndDate ?? null,
      status:            editItem?.status ?? "not_started",
    },
  });

  const watchedOwnerId = useWatch({ control: form.control, name: "ownerId" });
  const watchedCollaboratorIds = useWatch({ control: form.control, name: "collaboratorIds" });

  // Auto-remove owner from collaboratorIds when owner changes
  useEffect(() => {
    if (!watchedOwnerId) return;
    const current = form.getValues("collaboratorIds") ?? [];
    if (current.includes(watchedOwnerId)) {
      form.setValue("collaboratorIds", current.filter((id) => id !== watchedOwnerId));
    }
  }, [watchedOwnerId, form]);

  // Collaborator options: exclude the currently selected owner
  const collaboratorOptions = orgUsers.filter((u) => u.id !== watchedOwnerId);

  function toggleCollaborator(userId: string) {
    const current = form.getValues("collaboratorIds") ?? [];
    form.setValue(
      "collaboratorIds",
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId]
    );
  }

  function handleOpenChange(v: boolean) {
    if (!v) {
      form.reset();
      setServerError(null);
    }
    onOpenChange(v);
  }

  function onSubmit(values: PlanItemFormValues) {
    if (isClosed) return;
    setServerError(null);

    const fd = new FormData();
    fd.append("title", values.title);
    if (values.description) fd.append("description", values.description);
    if (values.baseline) fd.append("baseline", values.baseline);
    if (values.targetDescription) fd.append("targetDescription", values.targetDescription);
    if (values.targetValue !== null && values.targetValue !== undefined)
      fd.append("targetValue", String(values.targetValue));
    if (values.unitOfMeasure) fd.append("unitOfMeasure", values.unitOfMeasure);
    fd.append("weight", String(values.weight));
    fd.append("orderIndex", String(values.orderIndex));
    if (values.parentId) fd.append("parentId", values.parentId);
    if (values.ownerId) fd.append("ownerId", values.ownerId);
    // Collaborators: one entry per ID; server filters out owner
    for (const id of values.collaboratorIds ?? []) {
      fd.append("collaboratorIds", id);
    }
    if (values.dueDate) fd.append("dueDate", values.dueDate);
    fd.append("status", values.status);

    startTransition(async () => {
      const result = isEdit
        ? await updatePlanItem(editItem!.id, fd)
        : await createPlanItem(planId, fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof PlanItemFormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }

      handleOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 max-h-[90vh] overflow-y-auto"
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >

          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-6 py-4">
            <Dialog.Title className="text-base font-semibold text-foreground">
              {isEdit ? "Зорилт засах" : "Зорилт нэмэх"}
            </Dialog.Title>
            <Dialog.Close
              disabled={isPending}
              className="rounded-sm opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 p-6">

              {/* Гарчиг */}
              <FormField name="title" label="Гарчиг" required>
                <input
                  id="title"
                  {...form.register("title")}
                  placeholder="Зорилтын гарчиг"
                  className={inputClass}
                  disabled={isClosed}
                  autoFocus
                />
              </FormField>

              {/* Тайлбар */}
              <FormField name="description" label="Тайлбар">
                <textarea
                  id="description"
                  {...form.register("description")}
                  placeholder="Зорилтын тухай тайлбар..."
                  rows={2}
                  className={inputClass}
                  disabled={isClosed}
                />
              </FormField>

              {/* Суурь түвшин + Зорилтот үр дүн */}
              <div className="rounded-md border border-border bg-muted/30 p-3 space-y-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Зорилтын тайлбар
                </p>
                <FormField name="baseline" label="Суурь түвшин (одоогийн байдал)">
                  <textarea
                    id="baseline"
                    {...form.register("baseline")}
                    placeholder="Жишээ: Одоогоор системгүй, гараар хийгддэг..."
                    rows={2}
                    className={inputClass}
                    disabled={isClosed}
                  />
                </FormField>
                <FormField name="targetDescription" label="Зорилтот үр дүн">
                  <textarea
                    id="targetDescription"
                    {...form.register("targetDescription")}
                    placeholder="Жишээ: Систем нэвтэрч, автомат тайлан гарч байна..."
                    rows={2}
                    className={inputClass}
                    disabled={isClosed}
                  />
                </FormField>
              </div>

              {/* Тоон зорилт (нэмэлт) */}
              <div className="rounded-md border border-border bg-muted/30 p-3 space-y-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Тоон зорилт <span className="normal-case font-normal">(нэмэлт)</span>
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <FormField name="targetValue" label="Зорилтын утга">
                    <input
                      id="targetValue"
                      type="number"
                      step="any"
                      min="0"
                      {...form.register("targetValue")}
                      placeholder="Жишээ: 100"
                      className={inputClass}
                      disabled={isClosed}
                    />
                  </FormField>
                  <FormField name="unitOfMeasure" label="Хэмжих нэгж">
                    <input
                      id="unitOfMeasure"
                      {...form.register("unitOfMeasure")}
                      placeholder="хувь, тоо, төгрөг..."
                      className={inputClass}
                      disabled={isClosed}
                    />
                  </FormField>
                </div>
              </div>

              {/* Жин (usesWeighting үед харуул) */}
              {usesWeighting && (
                <FormField
                  name="weight"
                  label="Жин (%)"
                  required
                  hint="Нэг түвшний зорилтуудын жин нийлэгдэж 100% байх ёстой."
                >
                  <input
                    id="weight"
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    {...form.register("weight")}
                    className={inputClass}
                    disabled={isClosed}
                  />
                </FormField>
              )}

              {/* Эцэс зорилт */}
              <FormField name="parentId" label="Эцэс зорилт">
                <select
                  id="parentId"
                  {...form.register("parentId")}
                  className={inputClass}
                  disabled={isClosed}
                >
                  <option value="">— Дээд түвшин (эцэс зорилтгүй) —</option>
                  {parentOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </FormField>

              {/* Хариуцагч */}
              <FormField name="ownerId" label="Гол хариуцагч">
                <select
                  id="ownerId"
                  {...form.register("ownerId")}
                  className={inputClass}
                  disabled={isClosed}
                >
                  <option value="">— Хариуцагч сонгох —</option>
                  {orgUsers.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </FormField>

              {/* Хамтран хариуцагч */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-sm font-medium text-foreground">Хамтран хариуцагч</span>
                  {(watchedCollaboratorIds?.length ?? 0) > 0 && (
                    <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                      {watchedCollaboratorIds!.length}
                    </span>
                  )}
                </div>
                {collaboratorOptions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {orgUsers.length <= 1
                      ? "Байгууллагад нэмэлт хэрэглэгч байхгүй байна."
                      : "Гол хариуцагч сонгосноор бусад хэрэглэгчид жагсаална."}
                  </p>
                ) : (
                  <div className="max-h-36 overflow-y-auto rounded-md border border-border bg-muted/20 p-1">
                    {collaboratorOptions.map((u) => {
                      const checked = (watchedCollaboratorIds ?? []).includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm transition-colors hover:bg-muted/60 ${isClosed ? "pointer-events-none opacity-60" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCollaborator(u.id)}
                            disabled={isClosed}
                            className="h-3.5 w-3.5 rounded accent-primary"
                          />
                          <span className="flex-1 truncate text-foreground">{u.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Дуусах огноо + дараалал */}
              <div className="grid grid-cols-2 gap-3">
                <FormField name="dueDate" label="Дуусах огноо">
                  <input
                    id="dueDate"
                    type="date"
                    {...form.register("dueDate")}
                    className={inputClass}
                    disabled={isClosed}
                  />
                </FormField>
                {/* Order index — edit mode only; auto-assigned on create */}
                {editItem && (
                  <FormField name="orderIndex" label="Дараалал">
                    <input
                      id="orderIndex"
                      type="number"
                      min="0"
                      {...form.register("orderIndex")}
                      className={inputClass}
                      disabled={isClosed}
                    />
                  </FormField>
                )}
              </div>

              {/* Статус */}
              <FormField name="status" label="Статус" required>
                <select
                  id="status"
                  {...form.register("status")}
                  className={inputClass}
                  disabled={isClosed}
                >
                  {Object.entries(STATUS_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </FormField>

              {serverError && (
                <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {serverError}
                </p>
              )}

              {!isClosed && (
                <FormActions
                  onCancel={() => handleOpenChange(false)}
                  submitLabel={isEdit ? "Хадгалах" : "Нэмэх"}
                  isLoading={isPending}
                />
              )}
              {isClosed && (
                <p className="text-sm text-muted-foreground">
                  Хаагдсан төлөвлөгөөний зорилтыг засах боломжгүй.
                </p>
              )}
            </form>
          </FormProvider>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
