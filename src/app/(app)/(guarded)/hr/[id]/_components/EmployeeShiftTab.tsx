"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Clock, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormField, inputClass } from "@/components/shared";
import {
  setEmployeeShiftSettingSchema,
  computeWorkHours,
  type SetEmployeeShiftSettingInput,
} from "@/lib/validators/shift-types";
import { setEmployeeShiftSetting } from "@/server/actions/work-schedule";
import type { EffectiveShift, EmployeeShiftSettingData, ShiftTypeItem } from "@/server/actions/work-schedule";

const SOURCE_LABELS: Record<string, string> = {
  employee: "Хувийн тохиргоо",
  position: "Албан тушаалын default",
  custom:   "Хувийн цагийн тохиргоо",
};

interface Props {
  profileId:      string;
  canWrite:       boolean;
  effectiveShift: EffectiveShift;
  rawSetting:     EmployeeShiftSettingData | null;
  activeShiftTypes: ShiftTypeItem[];
}

type FormValues = SetEmployeeShiftSettingInput;

export function EmployeeShiftTab({
  profileId, canWrite, effectiveShift, rawSetting, activeShiftTypes,
}: Props) {
  const router = useRouter();
  const [editing, setEditing]         = useState(false);
  const [isPending, startTransition]  = useTransition();

  const form = useForm<FormValues>({
    resolver: zodResolver(setEmployeeShiftSettingSchema) as never,
    defaultValues: {
      employeeId:      profileId,
      shiftTypeId:     rawSetting?.shiftTypeId     ?? null,
      customStartTime: rawSetting?.customStartTime ?? "",
      customEndTime:   rawSetting?.customEndTime   ?? "",
    },
  });

  const startTime    = useWatch({ control: form.control, name: "customStartTime" });
  const endTime      = useWatch({ control: form.control, name: "customEndTime" });
  const shiftTypeId  = useWatch({ control: form.control, name: "shiftTypeId" });

  // "" = no personal shift → the position's shift applies (and keeps following the position)
  const positionShift = effectiveShift.positionShift;
  const selectedShift = shiftTypeId ? activeShiftTypes.find((s) => s.id === shiftTypeId) ?? null : positionShift;

  const computedHours = (() => {
    const s = startTime && /^\d{2}:\d{2}$/.test(startTime) ? startTime : selectedShift?.startTime.slice(0, 5);
    const e = endTime   && /^\d{2}:\d{2}$/.test(endTime)   ? endTime   : selectedShift?.endTime.slice(0, 5);
    if (s && e) return computeWorkHours(s, e, selectedShift?.breakMinutes ?? 0);
    return null;
  })();

  function openEdit() {
    form.reset({
      employeeId:      profileId,
      shiftTypeId:     rawSetting?.shiftTypeId     ?? null,
      customStartTime: rawSetting?.customStartTime ?? "",
      customEndTime:   rawSetting?.customEndTime   ?? "",
    });
    setEditing(true);
  }

  function onSubmit(values: FormValues) {
    startTransition(async () => {
      const result = await setEmployeeShiftSetting(values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Цагийн тохиргоо хадгалагдлаа.");
      setEditing(false);
      router.refresh();
    });
  }

  function handleClear() {
    startTransition(async () => {
      const result = await setEmployeeShiftSetting({
        employeeId:      profileId,
        shiftTypeId:     null,
        customStartTime: null,
        customEndTime:   null,
      });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Цагийн тохиргоо арилгагдлаа.");
      setEditing(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Effective shift display */}
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-semibold text-foreground">
            <Clock className="h-4 w-4 text-muted-foreground" />
            Бодит цагийн хуваарь
          </h3>
          {effectiveShift.source && (
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
              {SOURCE_LABELS[effectiveShift.source] ?? effectiveShift.source}
            </span>
          )}
        </div>

        {effectiveShift.shiftTypeName || effectiveShift.effectiveStartTime ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {effectiveShift.shiftTypeName && (
              <div>
                <p className="text-xs text-muted-foreground">Цагийн төрөл</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                  {effectiveShift.color && (
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: effectiveShift.color }}
                    />
                  )}
                  {effectiveShift.shiftTypeName}
                </p>
              </div>
            )}
            {effectiveShift.effectiveStartTime && (
              <div>
                <p className="text-xs text-muted-foreground">Эхлэх цаг</p>
                <p className="mt-0.5 font-medium tabular-nums text-foreground">{effectiveShift.effectiveStartTime}</p>
              </div>
            )}
            {effectiveShift.effectiveEndTime && (
              <div>
                <p className="text-xs text-muted-foreground">Дуусах цаг</p>
                <p className="mt-0.5 font-medium tabular-nums text-foreground">{effectiveShift.effectiveEndTime}</p>
              </div>
            )}
            {effectiveShift.workHours !== null && (
              <div>
                <p className="text-xs text-muted-foreground">Нэг ээлжийн цаг</p>
                <p className="mt-0.5 font-medium tabular-nums text-foreground">{effectiveShift.workHours.toFixed(2)} ц</p>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Цагийн хуваарь тохируулагдаагүй байна. Альбан тушаалын default эсвэл хувийн тохиргоо нэмнэ үү.
          </p>
        )}
      </div>

      {/* Edit form */}
      {canWrite && !editing && (
        <Button variant="outline" className="gap-2" onClick={openEdit}>
          <Pencil className="h-4 w-4" />
          Тохиргоо өөрчлөх
        </Button>
      )}

      {editing && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-foreground">Хувийн тохиргоо</h3>
            <button
              onClick={() => setEditing(false)}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {/* Hidden employeeId */}
              <input type="hidden" {...form.register("employeeId")} value={profileId} />

              <FormField name="shiftTypeId" label="Цагийн төрөл" hint={positionShift ? "Албан тушаалын цаг автоматаар сонгогдсон. Өөр цаг сонговол зөвхөн энэ ажилтанд үйлчилнэ" : "Албан тушаалд нь цаг тохируулаагүй байна"}>
                <select
                  id="shiftTypeId"
                  {...form.register("shiftTypeId")}
                  className={inputClass}
                >
                  <option value="">
                    {positionShift
                      ? `${positionShift.name} (${positionShift.startTime}–${positionShift.endTime}) — албан тушаалын цаг`
                      : "— Тохируулаагүй —"}
                  </option>
                  {activeShiftTypes.filter((st) => st.id !== positionShift?.id || st.id === rawSetting?.shiftTypeId).map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.startTime.slice(0, 5)}–{st.endTime.slice(0, 5)}, {st.workHours.toFixed(1)} ц)
                    </option>
                  ))}
                </select>
              </FormField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField name="customStartTime" label="Эхлэх цаг (override)" hint="Цагийн төрлийг дарна">
                  <input
                    id="customStartTime"
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    placeholder="08:00"
                    autoComplete="off"
                    {...form.register("customStartTime")}
                    className={inputClass}
                  />
                </FormField>
                <FormField name="customEndTime" label="Дуусах цаг (override)">
                  <input
                    id="customEndTime"
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    placeholder="17:00"
                    autoComplete="off"
                    {...form.register("customEndTime")}
                    className={inputClass}
                  />
                </FormField>
              </div>

              {computedHours !== null && (
                <p className="text-xs text-muted-foreground">
                  Үр дүнгийн ажлын цаг: <span className="font-medium text-foreground">{computedHours.toFixed(2)} цаг</span>
                </p>
              )}

              <div className="flex items-center gap-2 pt-2">
                <Button type="submit" disabled={isPending}>Хадгалах</Button>
                <Button type="button" variant="outline" onClick={() => setEditing(false)} disabled={isPending}>
                  Цуцлах
                </Button>
                {rawSetting && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="ml-auto text-danger-emphasis hover:bg-destructive/10"
                    onClick={handleClear}
                    disabled={isPending}
                  >
                    Тохиргоо арилгах
                  </Button>
                )}
              </div>
            </form>
          </FormProvider>
        </div>
      )}
    </div>
  );
}
