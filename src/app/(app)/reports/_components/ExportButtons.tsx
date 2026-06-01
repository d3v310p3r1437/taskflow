"use client";

import { FileSpreadsheet, Printer } from "lucide-react";

interface Props {
  planId: string;
}

export function ExportButtons({ planId }: Props) {
  return (
    <div className="flex items-center gap-2 print:hidden">
      <a
        href={`/api/reports/plan-fulfillment?planId=${planId}`}
        download
        className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground shadow-sm hover:bg-muted transition-colors"
      >
        <FileSpreadsheet className="h-4 w-4 text-green-600" />
        Excel татах
      </a>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground shadow-sm hover:bg-muted transition-colors"
      >
        <Printer className="h-4 w-4" />
        Хэвлэх
      </button>
    </div>
  );
}
