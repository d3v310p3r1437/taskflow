"use client";

import { useState } from "react";
import { CalendarRange, Table2 } from "lucide-react";
import { ScheduleReportClient } from "./ScheduleReportClient";
import { ScheduleMatrixReport } from "./ScheduleMatrixReport";
import { type OrgUnitOption, type PositionOption } from "@/server/actions/monthly-schedule";

interface Props {
  orgUnits: OrgUnitOption[];
  rotatingPositions: PositionOption[];
  initialYear: number;
  initialMonth: number;
}

type Tab = "monthly" | "matrix";

export function ScheduleReportTabs({ orgUnits, rotatingPositions, initialYear, initialMonth }: Props) {
  const [tab, setTab] = useState<Tab>("monthly");

  return (
    <div className="space-y-5">
      {/* Segmented control */}
      <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
        <TabButton active={tab === "monthly"} onClick={() => setTab("monthly")} icon={<CalendarRange className="h-4 w-4" />}>
          Сарын нэгтгэл
        </TabButton>
        <TabButton active={tab === "matrix"} onClick={() => setTab("matrix")} icon={<Table2 className="h-4 w-4" />}>
          Ажилтан × сар
        </TabButton>
      </div>

      {tab === "monthly" ? (
        <ScheduleReportClient
          orgUnits={orgUnits}
          rotatingPositions={rotatingPositions}
          initialYear={initialYear}
          initialMonth={initialMonth}
        />
      ) : (
        <ScheduleMatrixReport
          orgUnits={orgUnits}
          initialYear={initialYear}
          initialMonth={initialMonth}
        />
      )}
    </div>
  );
}

function TabButton({
  active, onClick, icon, children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        active
          ? "bg-card text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}
