"use client";

import { useState, useTransition, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { initiateEvaluation, type EmployeeOption } from "@/server/actions/performance-evaluations";
import { computePeriodDates, type PeriodType } from "@/lib/utils/period";

const PERIOD_TYPE_OPTIONS: { value: PeriodType; label: string }[] = [
  { value: "month",     label: "Сар" },
  { value: "quarter",   label: "Улирал" },
  { value: "half_year", label: "Хагас жил" },
  { value: "year",      label: "Жил" },
  { value: "custom",    label: "Тодорхой хугацаа" },
];

const MONTH_OPTIONS = [
  { value: 1,  label: "1-р сар" },
  { value: 2,  label: "2-р сар" },
  { value: 3,  label: "3-р сар" },
  { value: 4,  label: "4-р сар" },
  { value: 5,  label: "5-р сар" },
  { value: 6,  label: "6-р сар" },
  { value: 7,  label: "7-р сар" },
  { value: 8,  label: "8-р сар" },
  { value: 9,  label: "9-р сар" },
  { value: 10, label: "10-р сар" },
  { value: 11, label: "11-р сар" },
  { value: 12, label: "12-р сар" },
];

const QUARTER_OPTIONS = [
  { value: 1, label: "1-р улирал (1–3 сар)" },
  { value: 2, label: "2-р улирал (4–6 сар)" },
  { value: 3, label: "3-р улирал (7–9 сар)" },
  { value: 4, label: "4-р улирал (10–12 сар)" },
];

const HALF_YEAR_OPTIONS = [
  { value: 1, label: "Эхний хагас жил (1–6 сар)" },
  { value: 2, label: "Хоёр дахь хагас жил (7–12 сар)" },
];

const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = [currentYear - 1, currentYear, currentYear + 1];

interface Props {
  employees: EmployeeOption[];
}

export function InitiateEvaluationDialog({ employees }: Props) {
  const router    = useRouter();
  const [open, setOpen]         = useState(false);
  const [isPending, startTrans] = useTransition();
  const [error, setError]       = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Form state
  const [employeeId, setEmployeeId]   = useState("");
  const [periodType, setPeriodType]   = useState<PeriodType>("month");
  const [year, setYear]               = useState(currentYear);
  const [subPeriod, setSubPeriod]     = useState(1);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd]     = useState("");

  // Ажилтны жагсаалт — хэрэглэгч бичиж хайж болно
  const [search, setSearch]     = useState("");
  const filteredEmployees = useMemo(
    () =>
      employees.filter((e) => {
        const q = search.toLowerCase();
        return (
          e.lastName.toLowerCase().includes(q) ||
          e.firstName.toLowerCase().includes(q)
        );
      }),
    [employees, search],
  );

  function resetForm() {
    setEmployeeId("");
    setPeriodType("month");
    setYear(currentYear);
    setSubPeriod(1);
    setCustomStart("");
    setCustomEnd("");
    setSearch("");
    setError(null);
    setFieldErrors({});
  }

  function handleOpen(v: boolean) {
    if (!v) resetForm();
    setOpen(v);
  }

  // Мөчлөгийн огноог автомат тооцно
  const { periodStart, periodEnd } = computePeriodDates(
    periodType,
    year,
    subPeriod,
    customStart,
    customEnd,
  );

  async function handleSubmit() {
    setError(null);
    setFieldErrors({});
    startTrans(async () => {
      const result = await initiateEvaluation({
        employeeId,
        periodType,
        periodStart,
        periodEnd,
      });
      if (!result.ok) {
        setError(result.error);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        return;
      }
      setOpen(false);
      resetForm();
      router.push(`/evaluations/${result.data.id}`);
    });
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
      >
        <Plus className="h-4 w-4" />
        Үнэлгээ эхлүүлэх
      </button>

      <Dialog open={open} onOpenChange={handleOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Гүйцэтгэлийн үнэлгээ эхлүүлэх</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Ажилтан сонгох */}
            <div className="space-y-1.5">
              <Label>Ажилтан</Label>
              <Input
                placeholder="Нэрээр хайх..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="mb-1"
              />
              <div className="max-h-40 overflow-y-auto rounded-md border border-border">
                {filteredEmployees.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-muted-foreground">Ажилтан олдсонгүй.</p>
                ) : (
                  filteredEmployees.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setEmployeeId(e.id)}
                      className={`w-full px-3 py-2 text-left text-sm transition-colors hover:bg-muted ${
                        employeeId === e.id
                          ? "bg-primary/10 text-primary font-medium"
                          : "text-foreground"
                      }`}
                    >
                      {e.lastName} {e.firstName}
                    </button>
                  ))
                )}
              </div>
              {fieldErrors.employeeId && (
                <p className="text-xs text-destructive">{fieldErrors.employeeId}</p>
              )}
            </div>

            {/* Мөчлөгийн төрөл */}
            <div className="space-y-1.5">
              <Label>Мөчлөгийн төрөл</Label>
              <Select
                value={periodType}
                onValueChange={(v) => {
                  setPeriodType(v as PeriodType);
                  setSubPeriod(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PERIOD_TYPE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Жил (custom-аас бусад) */}
            {periodType !== "custom" && (
              <div className="space-y-1.5">
                <Label>Жил</Label>
                <Select
                  value={String(year)}
                  onValueChange={(v) => setYear(parseInt(v, 10))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {YEAR_OPTIONS.map((y) => (
                      <SelectItem key={y} value={String(y)}>
                        {y} он
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Сар */}
            {periodType === "month" && (
              <div className="space-y-1.5">
                <Label>Сар</Label>
                <Select
                  value={String(subPeriod)}
                  onValueChange={(v) => setSubPeriod(parseInt(v, 10))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTH_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={String(o.value)}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Улирал */}
            {periodType === "quarter" && (
              <div className="space-y-1.5">
                <Label>Улирал</Label>
                <Select
                  value={String(subPeriod)}
                  onValueChange={(v) => setSubPeriod(parseInt(v, 10))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUARTER_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={String(o.value)}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Хагас жил */}
            {periodType === "half_year" && (
              <div className="space-y-1.5">
                <Label>Хагас жил</Label>
                <Select
                  value={String(subPeriod)}
                  onValueChange={(v) => setSubPeriod(parseInt(v, 10))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HALF_YEAR_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={String(o.value)}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Custom огноо */}
            {periodType === "custom" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Эхлэх огноо</Label>
                  <Input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                  />
                  {fieldErrors.periodStart && (
                    <p className="text-xs text-destructive">{fieldErrors.periodStart}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Дуусах огноо</Label>
                  <Input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    min={customStart}
                  />
                </div>
              </div>
            )}

            {/* Тооцоологдсон мөчлөг — preview */}
            {(periodType !== "custom" || (customStart && customEnd)) && (
              <p className="text-xs text-muted-foreground rounded-lg bg-muted px-3 py-2">
                Хугацаа: <span className="font-medium text-foreground">{periodStart}</span>{" "}
                — <span className="font-medium text-foreground">{periodEnd}</span>
              </p>
            )}

            {error && (
              <p className="text-sm text-destructive rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
                {error}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => handleOpen(false)} disabled={isPending}>
              Болих
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={
                isPending ||
                !employeeId ||
                (periodType === "custom" && (!customStart || !customEnd))
              }
            >
              {isPending ? (
                <><Loader2 className="h-4 w-4 animate-spin mr-2" />Үүсгэж байна...</>
              ) : (
                "Эхлүүлэх"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
