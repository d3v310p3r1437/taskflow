"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, PowerOff, Power } from "lucide-react";
import { toast } from "sonner";
import { DataTable, DataCardField, ConfirmDialog, type ColumnDef } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { toggleShiftType } from "@/server/actions/work-schedule";
import type { ShiftTypeItem } from "@/server/actions/work-schedule";
import { ShiftTypeDialog } from "./ShiftTypeDialog";

interface Props {
  data: ShiftTypeItem[];
}

function formatTime(t: string) {
  return t.slice(0, 5);
}

/** Нэр — өнгөт цэг + нэр + Ротаци таг. Хүснэгт болон карт хоёул ашиглана. */
function renderName(row: ShiftTypeItem) {
  return (
    <div className="flex items-center gap-2">
      {row.color && (
        <span
          className="inline-block h-3 w-3 shrink-0 rounded-full"
          style={{ backgroundColor: row.color }}
        />
      )}
      <span className="font-medium text-foreground">{row.name}</span>
      {row.isRotating && (
        <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-900/30 dark:text-amber-400">
          Ротаци
        </span>
      )}
    </div>
  );
}

/** Төлвийн таг. Хүснэгт болон карт хоёул ашиглана. */
function renderStatus(row: ShiftTypeItem) {
  return (
    <span
      className={
        row.isActive
          ? "inline-flex items-center gap-1 rounded-full bg-green-200 px-2.5 py-0.5 text-xs font-semibold text-green-900 dark:bg-green-900/30 dark:text-green-400"
          : "inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground"
      }
    >
      {row.isActive ? "Идэвхтэй" : "Хаасан"}
    </span>
  );
}

export function ShiftTypesClient({ data }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialogOpen, setDialogOpen]   = useState(false);
  const [editing, setEditing]         = useState<ShiftTypeItem | null>(null);
  const [toggleTarget, setToggleTarget] = useState<ShiftTypeItem | null>(null);

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(row: ShiftTypeItem) {
    setEditing(row);
    setDialogOpen(true);
  }

  function handleSuccess() {
    router.refresh();
  }

  function handleToggleConfirm() {
    if (!toggleTarget) return Promise.resolve();
    return new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await toggleShiftType(toggleTarget.id);
        if (!result.ok) {
          toast.error(result.error);
        } else {
          toast.success(toggleTarget.isActive ? "Цагийн төрөл хаагдлаа." : "Цагийн төрөл идэвхжлээ.");
          router.refresh();
        }
        setToggleTarget(null);
        resolve();
      });
    });
  }

  type Row = ShiftTypeItem & Record<string, unknown>;

  function renderActions(row: Row) {
    return (
      <div className="flex items-center gap-1">
        <button
          onClick={() => openEdit(row)}
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="Засах"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => setToggleTarget(row)}
          disabled={isPending}
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          title={row.isActive ? "Хаах" : "Идэвхжүүлэх"}
        >
          {row.isActive
            ? <PowerOff className="h-3.5 w-3.5" />
            : <Power    className="h-3.5 w-3.5" />
          }
        </button>
      </div>
    );
  }

  const columns: ColumnDef<Row>[] = [
    {
      key:      "name",
      header:   "Нэр",
      sortable: true,
      render:   (row) => renderName(row),
    },
    {
      key:    "startTime",
      header: "Эхлэх",
      render: (row) => <span className="tabular-nums">{formatTime(row.startTime)}</span>,
    },
    {
      key:    "endTime",
      header: "Дуусах",
      render: (row) => <span className="tabular-nums">{formatTime(row.endTime)}</span>,
    },
    {
      key:    "breakMinutes",
      header: "Завсарлага",
      render: (row) => (
        <span className="text-muted-foreground">
          {row.breakMinutes > 0 ? `${row.breakMinutes} мин` : "—"}
        </span>
      ),
    },
    {
      key:    "workHours",
      header: "Ажлын цаг",
      render: (row) => (
        <span className="tabular-nums font-medium">{Number(row.workHours).toFixed(2)} ц</span>
      ),
    },
    {
      key:    "isActive",
      header: "Төлөв",
      render: (row) => renderStatus(row),
    },
    {
      key:    "id",
      header: "Үйлдэл",
      width:  "80px",
      render: (row) => renderActions(row),
    },
  ];

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={openCreate} className="gap-2">
          <Plus className="h-4 w-4" />
          Нэмэх
        </Button>
      </div>

      <DataTable
        columns={columns as ColumnDef<Record<string, unknown>>[]}
        data={data as Row[]}
        searchKey="name"
        searchPlaceholder="Нэрээр хайх..."
        rowKey="id"
        emptyTitle="Цагийн төрөл байхгүй"
        emptyDescription="Байгууллагын ажилтнуудад хэрэглэгдэх цагийн хуваарийн шаблон нэмнэ үү."
        renderMobileCard={(raw) => {
          const row = raw as Row;
          return (
            <>
              <div className="flex items-start gap-3">
                <span
                  className="h-11 w-11 shrink-0 rounded-xl border border-border bg-muted"
                  style={row.color ? { backgroundColor: row.color } : undefined}
                />
                <div className="min-w-0 flex-1 pt-0.5">{renderName(row)}</div>
              </div>
              <div className="mt-3 border-t border-border pt-1">
                <DataCardField label="Эхлэх">
                  <span className="tabular-nums">{formatTime(row.startTime)}</span>
                </DataCardField>
                <DataCardField label="Дуусах">
                  <span className="tabular-nums">{formatTime(row.endTime)}</span>
                </DataCardField>
                <DataCardField label="Завсарлага">
                  {row.breakMinutes > 0 ? `${row.breakMinutes} мин` : "—"}
                </DataCardField>
                <DataCardField label="Ажлын цаг">
                  <span className="tabular-nums font-medium">{Number(row.workHours).toFixed(2)} ц</span>
                </DataCardField>
                <DataCardField label="Төлөв">{renderStatus(row)}</DataCardField>
              </div>
              <div className="mt-2 flex justify-end border-t border-border pt-2">
                {renderActions(row)}
              </div>
            </>
          );
        }}
      />

      <ShiftTypeDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        onSuccess={handleSuccess}
      />

      <ConfirmDialog
        open={!!toggleTarget}
        onOpenChange={(open) => { if (!open) setToggleTarget(null); }}
        title={toggleTarget?.isActive ? "Цагийн төрөл хаах уу?" : "Идэвхжүүлэх үү?"}
        description={
          toggleTarget?.isActive
            ? `"${toggleTarget?.name}" цагийн төрлийг хаасны дараа шинэ тохируулганд сонгогдохгүй болно.`
            : `"${toggleTarget?.name}" цагийн төрлийг дахин идэвхжүүлэх гэж байна.`
        }
        onConfirm={handleToggleConfirm}
        variant={toggleTarget?.isActive ? "destructive" : "default"}
        confirmLabel={toggleTarget?.isActive ? "Хаах" : "Идэвхжүүлэх"}
      />
    </>
  );
}
