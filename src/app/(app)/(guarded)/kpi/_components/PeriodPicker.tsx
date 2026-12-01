"use client";

import { useEffect, useState } from "react";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { computePeriodDates, type PeriodType } from "@/lib/utils/period";

const PERIOD_TYPE_OPTIONS: { value: PeriodType; label: string }[] = [
  { value: "month",     label: "Сар" },
  { value: "quarter",   label: "Улирал" },
  { value: "half_year", label: "Хагас жил" },
  { value: "year",      label: "Жил" },
  { value: "custom",    label: "Тодорхой хугацаа" },
];

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `${i + 1}-р сар` }));
const QUARTER_OPTIONS = [
  { value: 1, label: "1-р улирал" },
  { value: 2, label: "2-р улирал" },
  { value: 3, label: "3-р улирал" },
  { value: 4, label: "4-р улирал" },
];
const HALF_YEAR_OPTIONS = [
  { value: 1, label: "Эхний хагас" },
  { value: 2, label: "Хоёр дахь хагас" },
];

const currentYear  = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1;
const YEAR_OPTIONS = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

interface Props {
  onChange: (periodStart: string, periodEnd: string) => void;
  /** KPI-002: manual values — month / quarter / year only */
  standardOnly?: boolean;
}

/** Мөчлөг сонгогч — сонголт өөрчлөгдөх бүрт onChange(periodStart, periodEnd) дуудна. */
export function PeriodPicker({ onChange, standardOnly = false }: Props) {
  const typeOptions = standardOnly
    ? PERIOD_TYPE_OPTIONS.filter((o) => o.value === "month" || o.value === "quarter" || o.value === "year")
    : PERIOD_TYPE_OPTIONS;
  const [periodType, setPeriodType]   = useState<PeriodType>("month");
  const [year, setYear]               = useState(currentYear);
  const [subPeriod, setSubPeriod]     = useState(currentMonth);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd]     = useState("");

  useEffect(() => {
    if (periodType === "custom" && (!customStart || !customEnd)) return;
    const { periodStart, periodEnd } = computePeriodDates(periodType, year, subPeriod, customStart, customEnd);
    onChange(periodStart, periodEnd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodType, year, subPeriod, customStart, customEnd]);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <Label className="text-xs">Мөчлөг</Label>
        <Select
          value={periodType}
          onValueChange={(v) => {
            const pt = v as PeriodType;
            setPeriodType(pt);
            setSubPeriod(pt === "month" ? currentMonth : 1);
          }}
        >
          <SelectTrigger className="w-[150px]" aria-label="Хугацааны төрөл"><SelectValue /></SelectTrigger>
          <SelectContent>
            {typeOptions.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {periodType !== "custom" && (
        <div className="space-y-1.5">
          <Label className="text-xs">Жил</Label>
          <Select value={String(year)} onValueChange={(v) => setYear(parseInt(v, 10))}>
            <SelectTrigger className="w-[110px]" aria-label="Он"><SelectValue /></SelectTrigger>
            <SelectContent>
              {YEAR_OPTIONS.map((y) => (
                <SelectItem key={y} value={String(y)}>{y} он</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {periodType === "month" && (
        <PeriodSubSelect label="Сар" value={subPeriod} options={MONTH_OPTIONS} onChange={setSubPeriod} />
      )}
      {periodType === "quarter" && (
        <PeriodSubSelect label="Улирал" value={subPeriod} options={QUARTER_OPTIONS} onChange={setSubPeriod} />
      )}
      {periodType === "half_year" && (
        <PeriodSubSelect label="Хагас жил" value={subPeriod} options={HALF_YEAR_OPTIONS} onChange={setSubPeriod} />
      )}

      {periodType === "custom" && (
        <>
          <div className="space-y-1.5">
            <Label className="text-xs">Эхлэх</Label>
            <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="w-[150px]" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Дуусах</Label>
            <Input type="date" value={customEnd} min={customStart} onChange={(e) => setCustomEnd(e.target.value)} className="w-[150px]" />
          </div>
        </>
      )}
    </div>
  );
}

function PeriodSubSelect({
  label, value, options, onChange,
}: {
  label: string;
  value: number;
  options: { value: number; label: string }[];
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Select value={String(value)} onValueChange={(v) => onChange(parseInt(v, 10))}>
        <SelectTrigger className="w-[130px]" aria-label="Улирал эсвэл сар"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
