"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider, Controller, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField, FormActions, inputClass } from "@/components/shared";
import {
  orgUnitFormSchema,
  ORG_UNIT_TYPES,
  ORG_UNIT_TYPE_LABELS,
  type OrgUnitFormValues,
} from "@/lib/validators/org-units";
import { createOrgUnit, updateOrgUnit } from "@/server/actions/org-units";
import type { OrgUnit } from "@/types";

interface OrgUnitFormProps {
  unit?: OrgUnit;
  allUnits: OrgUnit[];
  organizationId: string;
  defaultParentId?: string | null;
  returnUrl?: string;
}

export function OrgUnitForm({
  unit,
  allUnits,
  organizationId,
  defaultParentId,
  returnUrl,
}: OrgUnitFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  // Cast resolver: z.coerce.number() input type is broader than `number`, but
  // handleSubmit always delivers the OUTPUT type (OrgUnitFormValues) to onSubmit.
  const form = useForm<OrgUnitFormValues>({
    resolver: zodResolver(orgUnitFormSchema) as Resolver<OrgUnitFormValues>,
    defaultValues: {
      name:       unit?.name       ?? "",
      code:       unit?.code       ?? "",
      type:       unit?.type       ?? "department",
      parentId:   unit?.parentId   ?? defaultParentId ?? null,
      orderIndex: unit?.orderIndex ?? 0,
      isActive:   unit?.isActive   ?? true,
    },
  });

  const selfAndDescendantIds = unit ? getDescendantIds(allUnits, unit.id) : new Set<string>();
  const parentOptions = allUnits.filter(
    (u) => u.id !== unit?.id && !selfAndDescendantIds.has(u.id)
  );

  function onSubmit(values: OrgUnitFormValues) {
    setServerError(null);
    const fd = new FormData();
    fd.append("name",           values.name);
    if (values.code)              fd.append("code", values.code);
    fd.append("type",           values.type);
    fd.append("parentId",       values.parentId ?? "");
    fd.append("orderIndex",     String(values.orderIndex));
    fd.append("isActive",       String(values.isActive));
    fd.append("organizationId", organizationId);

    startTransition(async () => {
      const result = unit
        ? await updateOrgUnit(unit.id, fd)
        : await createOrgUnit(fd);

      if (!result.ok) {
        // Surface per-field server errors inline
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof OrgUnitFormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      router.push(returnUrl ?? "/units");
      router.refresh();
    });
  }

  const back = returnUrl ?? "/units";

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-xl space-y-5">
        {/* Name */}
        <FormField name="name" label="Нэгжийн нэр" required>
          <input
            id="name"
            {...form.register("name")}
            placeholder="Жишээ: Санхүүгийн хэлтэс"
            className={inputClass}
          />
        </FormField>

        {/* Code */}
        <FormField name="code" label="Код">
          <input
            id="code"
            {...form.register("code")}
            placeholder="Жишээ: FIN-01"
            className={inputClass}
          />
        </FormField>

        {/* Type */}
        <FormField name="type" label="Нэгжийн төрөл" required>
          <Controller
            control={form.control}
            name="type"
            render={({ field }) => (
              <select {...field} className={inputClass}>
                {ORG_UNIT_TYPES.map((t) => (
                  <option key={t} value={t}>{ORG_UNIT_TYPE_LABELS[t]}</option>
                ))}
              </select>
            )}
          />
        </FormField>

        {/* Parent unit */}
        <FormField name="parentId" label="Эцэг нэгж">
          <Controller
            control={form.control}
            name="parentId"
            render={({ field }) => (
              <select
                value={field.value ?? ""}
                onChange={(e) => field.onChange(e.target.value || null)}
                className={inputClass}
              >
                <option value="">— Дээд түвшин (root) —</option>
                {parentOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}{u.code ? ` (${u.code})` : ""}
                  </option>
                ))}
              </select>
            )}
          />
        </FormField>

        {/* Order index — no valueAsNumber needed; z.coerce.number() handles coercion */}
        <FormField name="orderIndex" label="Эрэмбэ" hint="Жагсаалтад харагдах дараалал (0 = эхний)">
          <input
            id="orderIndex"
            type="number"
            min={0}
            {...form.register("orderIndex")}
            className={`${inputClass} w-28`}
          />
        </FormField>

        {/* Is active */}
        <div className="flex items-center gap-3">
          <input
            id="isActive"
            type="checkbox"
            {...form.register("isActive")}
            className="h-4 w-4 rounded border-input accent-primary"
          />
          <label htmlFor="isActive" className="text-sm font-medium text-foreground">
            Идэвхтэй нэгж
          </label>
        </div>

        {/* General server error (shown only when not mapped to a specific field) */}
        {serverError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {serverError}
          </p>
        )}

        <FormActions
          onCancel={() => router.push(back)}
          submitLabel={unit ? "Хадгалах" : "Нэмэх"}
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}

function getDescendantIds(units: OrgUnit[], rootId: string): Set<string> {
  const ids = new Set<string>();
  const queue = [rootId];
  while (queue.length) {
    const id = queue.shift()!;
    units
      .filter((u) => u.parentId === id)
      .forEach((u) => { ids.add(u.id); queue.push(u.id); });
  }
  return ids;
}
