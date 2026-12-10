"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider, Controller, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2, LayoutGrid, Layers, DoorOpen, Users, Briefcase, FolderOpen, Globe,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { unitTypeFormSchema, type UnitTypeFormValues } from "@/lib/validators/unit-types";
import { AVAILABLE_ICONS } from "@/lib/unit-types-defaults";
import { createUnitType, updateUnitType } from "@/server/actions/unit-types";
import type { UnitType } from "@/types";

const ICON_MAP: Record<string, LucideIcon> = {
  Building2, LayoutGrid, Layers, DoorOpen, Users, Briefcase, FolderOpen, Globe,
};

interface UnitTypeFormProps {
  unitType?: UnitType;
  organizationId: string;
  returnUrl?: string;
}

export function UnitTypeForm({ unitType, organizationId, returnUrl }: UnitTypeFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<UnitTypeFormValues>({
    resolver: zodResolver(unitTypeFormSchema) as Resolver<UnitTypeFormValues>,
    defaultValues: {
      name:       unitType?.name       ?? "",
      icon:       unitType?.icon       ?? "",
      orderIndex: unitType?.orderIndex ?? 0,
      isActive:   unitType?.isActive   ?? true,
    },
  });

  const selectedIcon = form.watch("icon");
  const PreviewIcon: LucideIcon = selectedIcon ? (ICON_MAP[selectedIcon] ?? Building2) : Building2;

  function onSubmit(values: UnitTypeFormValues) {
    setServerError(null);
    const fd = new FormData();
    fd.append("name",           values.name);
    fd.append("icon",           values.icon ?? "");
    fd.append("orderIndex",     String(values.orderIndex));
    fd.append("isActive",       String(values.isActive));
    fd.append("organizationId", organizationId);

    startTransition(async () => {
      const result = unitType
        ? await updateUnitType(unitType.id, fd)
        : await createUnitType(fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof UnitTypeFormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      router.push(returnUrl ?? "/units?tab=types");
      router.refresh();
    });
  }

  const back = returnUrl ?? "/units?tab=types";

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-xl space-y-5">
        {/* Name */}
        <FormField name="name" label="Нэгжийн төрлийн нэр" required>
          <input
            id="name"
            {...form.register("name")}
            placeholder="Жишээ: Газ"
            className={inputClass}
          />
        </FormField>

        {/* Icon */}
        <FormField name="icon" label="Дүрс">
          <div className="flex items-center gap-3">
            <Controller
              control={form.control}
              name="icon"
              render={({ field }) => (
                <select
                  aria-label="Дүрс"
                  value={field.value ?? ""}
                  onChange={(e) => field.onChange(e.target.value || "")}
                  className={`${inputClass} flex-1`}
                >
                  <option value="">— Дүрсгүй —</option>
                  {AVAILABLE_ICONS.map((ic) => (
                    <option key={ic.name} value={ic.name}>{ic.label}</option>
                  ))}
                </select>
              )}
            />
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted">
              <PreviewIcon className="h-4 w-4 text-muted-foreground" />
            </div>
          </div>
        </FormField>

        {/* Order index — edit mode only; auto-assigned on create */}
        {unitType && (
          <FormField name="orderIndex" label="Эрэмбэ" hint="Жагсаалтад харагдах дараалал (0 = эхний)">
            <input
              id="orderIndex"
              type="number"
              min={0}
              {...form.register("orderIndex")}
              className={`${inputClass} w-28`}
            />
          </FormField>
        )}

        {/* Is active */}
        <div className="flex items-center gap-3">
          <input
            id="isActive"
            type="checkbox"
            {...form.register("isActive")}
            className="h-4 w-4 rounded border-input accent-primary"
          />
          <label htmlFor="isActive" className="text-sm font-medium text-foreground">
            Идэвхтэй
          </label>
        </div>

        {serverError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
            {serverError}
          </p>
        )}

        <FormActions
          onCancel={() => router.push(back)}
          submitLabel={unitType ? "Хадгалах" : "Нэмэх"}
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}
