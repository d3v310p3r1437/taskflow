"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { formatDate } from "@/lib/utils/format";

interface RetirementEmployee {
  userId: string;
  firstName: string;
  lastName: string;
  age: number;
  unitName: string | null;
  gender: string;
  status: "approaching" | "reached";
  retirementDate: string;
}

interface Props {
  data: RetirementEmployee[];
}

/** Q-56: approaching (within 2 years) and reached the retirement age (НДТХ 5, by birth year). */
export function RetirementAlertCard({ data }: Props) {
  if (data.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-2 text-sm font-semibold text-foreground flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          Тэтгэврийн нас
        </h3>
        <p className="text-sm text-muted-foreground">Тэтгэврийн насанд хүрсэн эсвэл ойрын 2 жилд хүрэх ажилтан олдсонгүй.</p>
      </div>
    );
  }

  const reached = data.filter((e) => e.status === "reached").length;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/20 p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4" />
          Тэтгэврийн нас
          <span className="rounded-full bg-amber-200 dark:bg-amber-800 px-2 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-200">
            {data.length}
          </span>
        </h3>
        <span className="text-xs text-amber-700 dark:text-amber-400">
          Хүрсэн {reached} · Ойрын 2 жилд {data.length - reached}
        </span>
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
        {data.map((emp) => (
          <Link
            key={emp.userId}
            href={`/hr/${emp.userId}`}
            className="flex items-center justify-between rounded-lg px-3 py-2 transition-colors hover:bg-amber-100 dark:hover:bg-amber-900/30"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-200 dark:bg-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200">
                {emp.lastName.charAt(0)}{emp.firstName.charAt(0)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-amber-900 dark:text-amber-100">
                  {emp.lastName} {emp.firstName}
                </p>
                {emp.unitName && (
                  <p className="truncate text-xs text-amber-700 dark:text-amber-400">{emp.unitName}</p>
                )}
              </div>
            </div>
            <div className="ml-3 shrink-0 text-right">
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">{emp.age} нас</p>
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {emp.status === "reached"
                  ? `Насанд хүрсэн (${formatDate(emp.retirementDate)})`
                  : `${formatDate(emp.retirementDate)}-нд хүрнэ`}
              </p>
            </div>
          </Link>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-amber-700/80 dark:text-amber-400/80">
        НДТХ 5-р зүйлээр төрсөн оноор тооцов. Гадаад иргэнийг хасав. Насанд хүрсэн нь ажлаас чөлөөлөх үндэслэл биш (ХТХ 145.2).
      </p>
    </div>
  );
}
