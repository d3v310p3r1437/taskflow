"use client";

import { useState, useTransition, useMemo, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { positionFormSchema, type PositionFormValues } from "@/lib/validators/positions";
import { createPosition, updatePosition } from "@/server/actions/positions";
import { POSITION_TYPES, POSITION_TYPE_LABELS } from "@/db/schema/employee-employment";

interface OrgUnit { id: string; name: string }
interface Position {
  id: string;
  name: string;
  description: string | null;
  orgUnitId: string | null;
  positionType: string | null;
}
interface SiblingPosition {
  id: string;
  name: string;
  orgUnitId: string | null;
  sortOrder: number;
}

interface PositionFormProps {
  position?: Position;
  orgUnits: OrgUnit[];
  defaultOrgUnitId?: string;
  allPositions: SiblingPosition[];
}

/** Compute the default insertAfter value for an existing position. */
function defaultInsertAfter(position: Position | undefined, allPositions: SiblingPosition[]): string {
  if (!position) return "last";
  const group = allPositions
    .filter((p) => (p.orgUnitId ?? "") === (position.orgUnitId ?? ""))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "mn"));
  const idx = group.findIndex((p) => p.id === position.id);
  if (idx <= 0) return "first";
  return group[idx - 1].id;
}

export function PositionForm({ position, orgUnits, defaultOrgUnitId, allPositions }: PositionFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<PositionFormValues>({
    resolver: zodResolver(positionFormSchema) as never,
    defaultValues: {
      name:         position?.name ?? "",
      description:  position?.description ?? "",
      orgUnitId:    position?.orgUnitId ?? defaultOrgUnitId ?? "",
      positionType: position?.positionType ?? "",
      insertAfter:  defaultInsertAfter(position, allPositions),
    },
  });

  const watchedOrgUnitId = form.watch("orgUnitId");

  // Reset insertAfter to "last" when the user switches org unit
  const prevOrgUnitId = useRef(watchedOrgUnitId);
  useEffect(() => {
    if (prevOrgUnitId.current !== watchedOrgUnitId) {
      form.setValue("insertAfter", "last");
      prevOrgUnitId.current = watchedOrgUnitId;
    }
  }, [watchedOrgUnitId, form]);

  // Siblings in the currently selected group, excluding the position being edited
  const groupSiblings = useMemo(
    () =>
      allPositions
        .filter(
          (p) =>
            (p.orgUnitId ?? "") === (watchedOrgUnitId ?? "") &&
            p.id !== position?.id,
        )
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "mn")),
    [allPositions, watchedOrgUnitId, position?.id],
  );

  function onSubmit(values: PositionFormValues) {
    setServerError(null);
    const fd = new FormData();
    fd.append("name", values.name);
    if (values.description)  fd.append("description", values.description);
    if (values.orgUnitId)    fd.append("orgUnitId", values.orgUnitId);
    if (values.positionType) fd.append("positionType", values.positionType);
    if (values.insertAfter)  fd.append("insertAfter", values.insertAfter);

    startTransition(async () => {
      const result = position
        ? await updatePosition(position.id, fd)
        : await createPosition(fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof PositionFormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      router.push("/units?tab=positions");
      router.refresh();
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-xl space-y-5">
        <FormField name="name" label="Нэр" required>
          <input
            id="name"
            {...form.register("name")}
            placeholder="Жишээ: Ахлах инженер"
            className={inputClass}
          />
        </FormField>

        <FormField name="orgUnitId" label="Нэгж" hint="Хоосон үлдээвэл бүх нэгжид нийтлэг">
          <select id="orgUnitId" {...form.register("orgUnitId")} className={inputClass}>
            <option value="">— Нэгж сонгохгүй (нийтлэг) —</option>
            {orgUnits.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </FormField>

        <FormField
          name="insertAfter"
          label="Байрлал"
          hint={
            groupSiblings.length === 0
              ? "Энэ бүлэгт өөр албан тушаал байхгүй — эхний байрлалд нэмэгдэнэ"
              : "Аль байрлалд оруулах"
          }
        >
          <select id="insertAfter" {...form.register("insertAfter")} className={inputClass}>
            <option value="first">— Эхэнд —</option>
            {groupSiblings.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}-ын дараа
              </option>
            ))}
            <option value="last">— Сүүлд —</option>
          </select>
        </FormField>

        <FormField name="positionType" label="Төрөл" hint="Албан тушаалын ангилал төрөл">
          <select id="positionType" {...form.register("positionType")} className={inputClass}>
            <option value="">— Тодорхойгүй —</option>
            {POSITION_TYPES.map((t) => (
              <option key={t} value={t}>{POSITION_TYPE_LABELS[t]}</option>
            ))}
          </select>
        </FormField>

        <FormField name="description" label="Тайлбар">
          <textarea
            id="description"
            {...form.register("description")}
            placeholder="Энэ албан тушаалын үүрэг, чиг үүрэг..."
            rows={3}
            className={inputClass}
          />
        </FormField>

        {serverError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
            {serverError}
          </p>
        )}

        <FormActions
          onCancel={() => router.push("/units?tab=positions")}
          submitLabel={position ? "Хадгалах" : "Нэмэх"}
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}
