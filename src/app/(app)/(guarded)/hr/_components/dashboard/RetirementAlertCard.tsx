"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { formatDate } from "@/lib/utils/format";
import { PENSION_BASIS_LABELS, type PensionBasis } from "@/lib/hr/pension-basis";

interface RetirementEmployee {
  userId: string;
  firstName: string;
  lastName: string;
  age: number | null;
  unitName: string | null;
  gender: string;
  status: "approaching" | "reached";
  retirementDate: string;
  basis?: PensionBasis;
}

interface Props {
  data: RetirementEmployee[];
}

/** Q-56: approaching (within 2 years) and reached the retirement age — 5.1.1 by birth year,
 *  or the HR-set concessional basis (RM-05, 5.1.2–5.1.7). */
export function RetirementAlertCard({ data }: Props) {
  if (data.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-2 text-sm font-semibold text-foreground flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-warning" />
          Тэтгэврийн нас
        </h3>
        <p className="text-sm text-muted-foreground">Тэтгэврийн насанд хүрсэн эсвэл ойрын 2 жилд хүрэх ажилтан олдсонгүй.</p>
      </div>
    );
  }

  const reached = data.filter((e) => e.status === "reached").length;

  return (
    <div className="rounded-xl border border-warning/30 bg-warning-subtle p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-warning-emphasis flex items-center gap-2">
          <AlertTriangle className="h-4 w-4" />
          Тэтгэврийн нас
          <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-xs font-bold text-warning-emphasis">
            {data.length}
          </span>
        </h3>
        <span className="text-xs text-warning-emphasis">
          Хүрсэн {reached} · Ойрын 2 жилд {data.length - reached}
        </span>
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
        {data.map((emp) => (
          <Link
            key={emp.userId}
            href={`/hr/${emp.userId}`}
            className="flex items-center justify-between rounded-lg px-3 py-2 transition-colors hover:bg-warning-subtle"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-xs font-bold text-warning-emphasis">
                {emp.lastName.charAt(0)}{emp.firstName.charAt(0)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-warning-emphasis">
                  {emp.lastName} {emp.firstName}
                  {emp.basis && emp.basis !== "general" && (
                    <span
                      className="ml-2 rounded-full bg-warning-subtle px-1.5 py-0.5 text-xs font-semibold text-warning-emphasis"
                      title={PENSION_BASIS_LABELS[emp.basis]}
                    >
                      {emp.basis}
                      <span className="sr-only"> ({PENSION_BASIS_LABELS[emp.basis]})</span>
                    </span>
                  )}
                </p>
                {emp.unitName && (
                  <p className="truncate text-xs text-warning-emphasis">{emp.unitName}</p>
                )}
              </div>
            </div>
            <div className="ml-3 shrink-0 text-right">
              {emp.age !== null && <p className="text-sm font-semibold text-warning-emphasis">{emp.age} нас</p>}
              <p className="text-xs text-warning-emphasis">
                {emp.status === "reached"
                  ? `Насанд хүрсэн (${formatDate(emp.retirementDate)})`
                  : `${formatDate(emp.retirementDate)}-нд хүрнэ`}
              </p>
            </div>
          </Link>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-warning-emphasis/80">
        Тэтгэврийн тухай хуулийн 5.1-ээр: төрсөн оноор (5.1.1) эсвэл ХН-ийн сонгосон хөнгөлөлттэй үндэслэлээр. Гадаад иргэнийг хасав. Насанд хүрсэн нь ажлаас чөлөөлөх үндэслэл биш (ХТХ 145.2).
      </p>
    </div>
  );
}
