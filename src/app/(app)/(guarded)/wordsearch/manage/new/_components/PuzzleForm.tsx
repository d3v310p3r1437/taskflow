"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createPuzzle } from "@/server/actions/wordsearch";
import { WORDSEARCH_LANGUAGE, WORDSEARCH_LANGUAGE_LABELS, type WordSearchLanguage } from "@/db/schema/wordsearch";
import { estimateMaxWordCount } from "@/lib/wordsearch/generate";

// Зөвлөмжийн hint зөвхөн ерөнхий чиглэл өгнө — бодит дундаж үгийн урт сангаас
// шалтгаалдаг тул энд ойролцоо тогтмол (7 үсэг) ашиглав.
const ASSUMED_AVG_WORD_LENGTH = 7;

interface Props {
  categories: string[];
}

export function PuzzleForm({ categories }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  const [title, setTitle] = useState("");
  const [gridRows, setGridRows] = useState(15);
  const [gridCols, setGridCols] = useState(15);
  const [language, setLanguage] = useState<WordSearchLanguage>("mn");
  const [category, setCategory] = useState("");
  const [wordCount, setWordCount] = useState(15);
  const [registrationOpensAt, setRegistrationOpensAt] = useState("");
  const [registrationClosesAt, setRegistrationClosesAt] = useState("");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");

  const recommendedMax = useMemo(
    () => estimateMaxWordCount(gridRows, gridCols, ASSUMED_AVG_WORD_LENGTH),
    [gridRows, gridCols],
  );

  function handleSubmit() {
    setErrors({});
    setServerError("");
    start(async () => {
      const res = await createPuzzle({
        title, gridRows, gridCols, language, category: category || undefined, wordCount,
        registrationOpensAt, registrationClosesAt,
      });
      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        setServerError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(`${res.data.placedCount}/${res.data.totalWords} үг багтлаа.`);
      router.push(`/wordsearch/manage/${res.data.id}`);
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
            placeholder="Жишээ: 7-р сарын үг олдог"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          {errors.title && <p className="text-xs text-destructive">{errors.title}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Хэл</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as WordSearchLanguage)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {WORDSEARCH_LANGUAGE.map((l) => (
                <option key={l} value={l}>{WORDSEARCH_LANGUAGE_LABELS[l]}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Ангилал</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="">Бүх ангилал</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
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
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Олох үгийн тоо</label>
            <input
              type="number"
              min={3}
              max={100}
              value={wordCount}
              onChange={(e) => setWordCount(Math.max(3, Math.min(100, parseInt(e.target.value) || 3)))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.wordCount && <p className="text-xs text-destructive">{errors.wordCount}</p>}
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Энэ хэмжээнд ойролцоогоор <strong>{recommendedMax}</strong> үг хүртэл сайн байрлана (дундаж
          7 үсэгтэй үгээр тооцов). Илүү сонговол зарим үг байрлуулах зай олдохгүй алгасагдаж болно.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Бүртгэлийн хугацаа (заавал биш)</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Бүртгэл эхлэх хугацаа</label>
            <input
              type="datetime-local"
              value={registrationOpensAt}
              onChange={(e) => setRegistrationOpensAt(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.registrationOpensAt && <p className="text-xs text-destructive">{errors.registrationOpensAt}</p>}
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Бүртгэл дуусах хугацаа</label>
            <input
              type="datetime-local"
              value={registrationClosesAt}
              onChange={(e) => setRegistrationClosesAt(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.registrationClosesAt && <p className="text-xs text-destructive">{errors.registrationClosesAt}</p>}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Энэ хугацаанд ажилтан зөвхөн мэдээлэл үзэж "Нэгдэх" боломжтой (тор харагдахгүй). Бүртгэл дуусахад зөвхөн нэгдсэн ажилтнууд тоглож эхэлнэ.
          Дуусах хугацаа сонгоогүй бол дэлгэрэнгүй хуудаснаас "Тоглолт эхлүүлэх" товчоор гараар эхлүүлнэ.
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
