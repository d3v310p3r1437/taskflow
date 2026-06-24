"use client";

import { CalendarDays, CheckCircle2, Clock, TrendingDown, AlertCircle } from "lucide-react";
import type { LeaveEntitlementInfo } from "@/server/actions/annual-leave";

interface Props {
  info: LeaveEntitlementInfo;
}

function StatBox({
  icon: Icon,
  label,
  value,
  colorClass,
}: {
  icon: React.ElementType;
  label: string;
  value: number;
  colorClass: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
      <div className={`flex items-center gap-2 text-sm font-medium ${colorClass}`}>
        <Icon className="h-4 w-4" />
        {label}
      </div>
      <div className="mt-1 text-3xl font-bold text-foreground">
        {value}
        <span className="ml-1 text-base font-normal text-muted-foreground">өдөр</span>
      </div>
    </div>
  );
}

function formatEligibleDate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return `${d.getFullYear()} оны ${d.getMonth() + 1}-р сарын ${d.getDate()}`;
}

export function LeaveEntitlementCard({ info }: Props) {
  const pct =
    info.entitlementDays > 0
      ? Math.round(((info.usedDays + info.pendingDays) / info.entitlementDays) * 100)
      : 0;
  const usedPct = info.entitlementDays > 0 ? (info.usedDays    / info.entitlementDays) * 100 : 0;
  const pendPct = info.entitlementDays > 0 ? (info.pendingDays / info.entitlementDays) * 100 : 0;

  const year = new Date().getFullYear();

  return (
    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
      {/* Eligibility warning */}
      {info.eligibilityError && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30 px-3 py-2.5 text-sm">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="text-amber-800 dark:text-amber-300">
            <span className="font-medium">{info.eligibilityError}</span>
            {info.eligibleFrom && (
              <span className="ml-1 text-amber-700 dark:text-amber-400">
                {formatEligibleDate(info.eligibleFrom)}-аас амралт авах боломжтой.
              </span>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">{year} оны амралтын эрх</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Нийт стаж: {info.serviceYears} жил
            {info.workCondition === "harmful" && " · Хэвийн бус нөхцөл"}
            {info.isDisabledOrMinor && " · Хөгжлийн бэрхшээлтэй/насанд хүрээгүй"}
            {info.leaveExtraDays > 0 && ` · Нэмэлт: +${info.leaveExtraDays} өдөр`}
          </p>
        </div>
        <div className="text-right">
          <span className="text-2xl font-bold text-foreground">{pct}%</span>
          <p className="text-xs text-muted-foreground">ашигласан</p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
        <div className="flex h-full">
          <div className="bg-primary transition-all"    style={{ width: `${usedPct}%` }} />
          <div className="bg-amber-400 transition-all"  style={{ width: `${pendPct}%` }} />
        </div>
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-primary inline-block" />
          Ашигласан
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400 inline-block" />
          Хүлээгдэж буй
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-muted-foreground/30 inline-block" />
          Үлдэгдэл
        </span>
      </div>

      {/* Stat boxes */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatBox icon={CalendarDays}  label="Нийт эрх"      value={info.entitlementDays} colorClass="text-primary" />
        <StatBox icon={CheckCircle2}  label="Ашигласан"     value={info.usedDays}        colorClass="text-green-600 dark:text-green-400" />
        <StatBox icon={Clock}         label="Хүлээгдэж буй" value={info.pendingDays}      colorClass="text-amber-600 dark:text-amber-400" />
        <StatBox icon={TrendingDown}  label="Үлдэгдэл"      value={info.remainingDays}    colorClass="text-sky-600 dark:text-sky-400" />
      </div>
    </div>
  );
}
