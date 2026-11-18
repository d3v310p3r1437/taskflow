"use client";

import { useEffect, useTransition } from "react";
import { useForm, FormProvider, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, X } from "lucide-react";
import { FormField, inputClass } from "@/components/shared";
import {
  createShiftTypeSchema,
  computeWorkHours,
  type CreateShiftTypeInput,
} from "@/lib/validators/shift-types";
import { createShiftType, updateShiftType } from "@/server/actions/work-schedule";
import { longShiftWarning } from "@/lib/work-schedule/rules";
import type { ShiftTypeItem } from "@/server/actions/work-schedule";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing?: ShiftTypeItem | null;
  onSuccess: () => void;
}

type FormValues = CreateShiftTypeInput;

export function ShiftTypeDialog({ open, onOpenChange, editing, onSuccess }: Props) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<FormValues>({
    resolver: zodResolver(createShiftTypeSchema) as never,
    defaultValues: {
      name:         "",
      startTime:    "08:00",
      endTime:      "17:00",
      breakMinutes: 60,
      isRotating:   false,
      workHours:    8,
      color:        "",
    },
  });

  // Populate form when editing
  useEffect(() => {
    if (open && editing) {
      form.reset({
        name:         editing.name,
        startTime:    editing.startTime.slice(0, 5),
        endTime:      editing.endTime.slice(0, 5),
        breakMinutes: editing.breakMinutes,
        isRotating:   editing.isRotating,
        workHours:    editing.workHours,
        color:        editing.color ?? "",
      });
    } else if (open && !editing) {
      form.reset({
        name:         "",
        startTime:    "08:00",
        endTime:      "17:00",
        breakMinutes: 60,
        isRotating:   false,
        workHours:    8,
        color:        "",
      });
    }
  }, [open, editing, form]);

  // Auto-compute workHours preview when start/end/break change
  const startTime    = useWatch({ control: form.control, name: "startTime" });
  const endTime      = useWatch({ control: form.control, name: "endTime" });
  const breakMinutes = useWatch({ control: form.control, name: "breakMinutes" });

  useEffect(() => {
    const sOk = /^\d{2}:\d{2}$/.test(startTime ?? "");
    const eOk = /^\d{2}:\d{2}$/.test(endTime ?? "");
    if (sOk && eOk) {
      const computed = computeWorkHours(startTime, endTime, Number(breakMinutes) || 0);
      form.setValue("workHours", computed, { shouldValidate: false });
    }
  }, [startTime, endTime, breakMinutes, form]);

  function onSubmit(values: FormValues) {
    startTransition(async () => {
      const result = editing
        ? await updateShiftType(editing.id, values)
        : await createShiftType(values);

      if (!result.ok) {
        if ("fieldErrors" in result && result.fieldErrors) {
          for (const [field, msg] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof FormValues, { message: msg });
          }
        }
        toast.error(result.error);
        return;
      }

      toast.success(editing ? "Цагийн төрөл шинэчлэгдлээ." : "Цагийн төрөл нэмэгдлээ.");
      onOpenChange(false);
      onSuccess();
    });
  }

  const computed   = useWatch({ control: form.control, name: "workHours" });
  const colorValue = (useWatch({ control: form.control, name: "color" }) as string) ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "Цагийн төрөл засах" : "Шинэ цагийн төрөл"}</DialogTitle>
          <DialogDescription>
            Нэг ээлжийн цагийн хуваарийн шаблон тодорхойлно.
          </DialogDescription>
        </DialogHeader>

        <FormProvider {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-2">

            <FormField name="name" label="Нэр" required>
              <input
                id="name"
                {...form.register("name")}
                placeholder="Жишээ: Өдрийн ажил"
                className={inputClass}
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField name="startTime" label="Эхлэх цаг" required>
                <input
                  id="startTime"
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  placeholder="08:00"
                  autoComplete="off"
                  {...form.register("startTime")}
                  className={inputClass}
                />
              </FormField>
              <FormField name="endTime" label="Дуусах цаг" required>
                <input
                  id="endTime"
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  placeholder="17:00"
                  autoComplete="off"
                  {...form.register("endTime")}
                  className={inputClass}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField name="breakMinutes" label="Завсарлага (мин)">
                <input
                  id="breakMinutes"
                  type="number"
                  min={0}
                  max={480}
                  {...form.register("breakMinutes")}
                  className={inputClass}
                />
              </FormField>
              <FormField name="workHours" label="Ажлын цаг" hint="Автомат тооцоо">
                <input
                  id="workHours"
                  type="number"
                  step="0.01"
                  min={0.1}
                  max={24}
                  {...form.register("workHours")}
                  className={inputClass}
                />
              </FormField>
            </div>

            {/* SCHED-005 / Q-54: legal notice for shifts longer than 12 h (e.g. 24 h) */}
            {longShiftWarning(Number(computed)) && (
              <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200">
                {longShiftWarning(Number(computed))}
              </p>
            )}

            {/* Computed preview */}
            {computed !== undefined && (
              <p className="text-xs text-muted-foreground">
                Нэг ээлжийн ажлын цаг: <span className="font-medium text-foreground">{Number(computed).toFixed(2)} цаг</span>
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField name="color" label="Өнгө (заавал биш)">
                <div className="flex items-center gap-2">
                  <label className="relative cursor-pointer shrink-0">
                    <input
                      type="color"
                      value={colorValue || "#6366f1"}
                      onChange={(e) => form.setValue("color", e.target.value, { shouldValidate: true })}
                      className="sr-only"
                    />
                    <div
                      className="h-9 w-9 rounded-lg border-2 border-input transition-all hover:border-primary"
                      style={colorValue ? { backgroundColor: colorValue } : undefined}
                    >
                      {!colorValue && (
                        <span className="flex h-full w-full items-center justify-center text-muted-foreground text-sm select-none">
                          +
                        </span>
                      )}
                    </div>
                  </label>
                  {colorValue ? (
                    <>
                      <span className="font-mono text-sm text-foreground">{colorValue}</span>
                      <button
                        type="button"
                        onClick={() => form.setValue("color", "", { shouldValidate: true })}
                        className="text-muted-foreground hover:text-destructive transition-colors"
                        title="Өнгө арилгах"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground">Сонгоогүй</span>
                  )}
                </div>
              </FormField>

              <FormField name="isRotating" label="Ээлжийн эсэх">
                <div className="flex items-center gap-2 mt-1.5">
                  <input
                    id="isRotating"
                    type="checkbox"
                    {...form.register("isRotating")}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <label htmlFor="isRotating" className="text-sm text-muted-foreground select-none cursor-pointer">
                    Ротацийн ээлж
                  </label>
                </div>
              </FormField>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                Цуцлах
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editing ? "Хадгалах" : "Нэмэх"}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
