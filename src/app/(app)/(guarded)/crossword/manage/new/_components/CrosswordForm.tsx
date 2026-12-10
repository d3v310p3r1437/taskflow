"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AudienceSelector, type AudienceOption } from "@/components/shared/AudienceSelector";
import { createCrossword } from "@/server/actions/crossword";
import type { QuizAudienceType } from "@/db/schema/quiz";

interface Props {
  units:     AudienceOption[];
  positions: AudienceOption[];
  users:     AudienceOption[];
}

export function CrosswordForm({ units, positions, users }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  const [title, setTitle] = useState("");
  const [gridRows, setGridRows] = useState(15);
  const [gridCols, setGridCols] = useState(15);
  const [audienceType, setAudienceType] = useState<QuizAudienceType>("all");
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [registrationOpensAt, setRegistrationOpensAt] = useState("");
  const [registrationClosesAt, setRegistrationClosesAt] = useState("");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");

  function handleSubmit() {
    setErrors({});
    setServerError("");
    start(async () => {
      const res = await createCrossword({ title, gridRows, gridCols, audienceType, targetIds, registrationOpensAt, registrationClosesAt });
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
          {errors.title && <p className="text-xs text-danger-emphasis">{errors.title}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Мөрийн тоо</label>
            <input
              aria-label="Мөрийн тоо"
              type="number"
              min={5}
              max={30}
              value={gridRows}
              onChange={(e) => setGridRows(Math.max(5, Math.min(30, parseInt(e.target.value) || 5)))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.gridRows && <p className="text-xs text-danger-emphasis">{errors.gridRows}</p>}
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Баганын тоо</label>
            <input
              aria-label="Баганын тоо"
              type="number"
              min={5}
              max={30}
              value={gridCols}
              onChange={(e) => setGridCols(Math.max(5, Math.min(30, parseInt(e.target.value) || 5)))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.gridCols && <p className="text-xs text-danger-emphasis">{errors.gridCols}</p>}
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Асуултыг сангаас автоматаар санамсаргүй сонгож, хэмжээнд хамгийн олныг багтаана. Үгийн сүлжээ үүссэний дараа "Дахин үүсгэх" товчоор шинэ сонголт/байрлалаар дахин турших боломжтой.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Бүртгэлийн хугацаа (заавал биш)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Бүртгэл эхлэх хугацаа</label>
            <input
              aria-label="Бүртгэл эхлэх хугацаа"
              type="datetime-local"
              value={registrationOpensAt}
              onChange={(e) => setRegistrationOpensAt(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.registrationOpensAt && <p className="text-xs text-danger-emphasis">{errors.registrationOpensAt}</p>}
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Бүртгэл дуусах хугацаа</label>
            <input
              aria-label="Бүртгэл дуусах хугацаа"
              type="datetime-local"
              value={registrationClosesAt}
              onChange={(e) => setRegistrationClosesAt(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.registrationClosesAt && <p className="text-xs text-danger-emphasis">{errors.registrationClosesAt}</p>}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Энэ хугацаанд ажилтан зөвхөн мэдээлэл үзэж "Нэгдэх" боломжтой (тор харагдахгүй). Бүртгэл дуусахад зөвхөн нэгдсэн ажилтнууд тоглож эхэлнэ.
          Дуусах хугацаа сонгоогүй бол дэлгэрэнгүй хуудаснаас "Тоглолт эхлүүлэх" товчоор гараар эхлүүлнэ.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Хамрагдах хүрээ</h2>
        <AudienceSelector
          audienceType={audienceType}
          targetIds={targetIds}
          units={units}
          positions={positions}
          users={users}
          onAudienceChange={setAudienceType}
          onTargetIdsChange={setTargetIds}
          error={errors.targetIds}
        />
        <p className="text-xs text-muted-foreground">
          {audienceType === "all"
            ? "Бүх ажилтанд харагдана — дараа нэмэгдсэн ажилтанд ч автоматаар оногдоно."
            : "Үүсгэх агшинд хамрагдах ажилтны жагсаалт тогтоогдоно (snapshot). Дараа нэмэгдсэн ажилтнуудад автоматаар оногдохгүй."}
        </p>
      </div>

      {serverError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-danger-emphasis">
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
