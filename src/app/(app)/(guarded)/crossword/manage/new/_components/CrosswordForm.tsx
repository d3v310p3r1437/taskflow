"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createCrossword } from "@/server/actions/crossword";

export function CrosswordForm() {
  const router = useRouter();
  const [isPending, start] = useTransition();

  const [title, setTitle] = useState("");
  const [gridRows, setGridRows] = useState(15);
  const [gridCols, setGridCols] = useState(15);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");

  function handleSubmit() {
    setErrors({});
    setServerError("");
    start(async () => {
      const res = await createCrossword({ title, gridRows, gridCols });
      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        setServerError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(`${res.data.placedCount} асуулттай сүлжээ үүслээ.`);
      router.push(`/crossword/manage/${res.data.id}`);
    });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Гарчиг</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Жишээ: 7-р сарын үгийн сүлжээ"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          {errors.title && <p className="text-xs text-destructive">{errors.title}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Мөрийн тоо</label>
            <input
              type="number"
              min={5}
              max={30}
              value={gridRows}
              onChange={(e) => setGridRows(Math.max(5, Math.min(30, parseInt(e.target.value) || 5)))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.gridRows && <p className="text-xs text-destructive">{errors.gridRows}</p>}
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Баганын тоо</label>
            <input
              type="number"
              min={5}
              max={30}
              value={gridCols}
              onChange={(e) => setGridCols(Math.max(5, Math.min(30, parseInt(e.target.value) || 5)))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.gridCols && <p className="text-xs text-destructive">{errors.gridCols}</p>}
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Асуултыг сангаас автоматаар санамсаргүй сонгож, тор хэмжээнд хамгийн олныг багтаана. Тор үүссэний дараа "Дахин үүсгэх" товчоор шинэ сонголт/байрлалаар дахин турших боломжтой.
        </p>
      </div>

      {serverError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {serverError}
        </div>
      )}

      <div className="flex justify-end">
        <button
          onClick={handleSubmit}
          disabled={isPending || !title.trim()}
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
        >
          {isPending ? "Үүсгэж байна..." : "Үүсгэх"}
        </button>
      </div>
    </div>
  );
}
