"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createPuzzle } from "@/server/actions/wordsearch";
import {
  WORDSEARCH_LANGUAGE, WORDSEARCH_LANGUAGE_LABELS, WORDSEARCH_MODE, WORDSEARCH_MODE_LABELS,
  WORDSEARCH_WORD_SOURCE, type WordSearchLanguage, type WordSearchMode, type WordSearchWordSource,
} from "@/db/schema/wordsearch";
import {
  COLLECT_MIN_PER_USER, COLLECT_MAX_PER_USER, COLLECT_LIMIT_FLOOR, COLLECT_LIMIT_CEIL,
} from "@/lib/wordsearch/collect";
import { estimateMaxWordCount } from "@/lib/wordsearch/generate";
import { AudienceSelector, type AudienceOption } from "@/components/shared/AudienceSelector";
import type { QuizAudienceType } from "@/db/schema/quiz";

// Зөвлөмжийн hint зөвхөн ерөнхий чиглэл өгнө — бодит дундаж үгийн урт сангаас
// шалтгаалдаг тул энд ойролцоо тогтмол (7 үсэг) ашиглав.
const ASSUMED_AVG_WORD_LENGTH = 7;

interface Props {
  categories: string[];
  units:      AudienceOption[];
  positions:  AudienceOption[];
  users:      AudienceOption[];
}

// Бичих явцад ХЭЗЭЭ Ч клампдахгүй (эс бол жишээ нь "15" бичихэд эхний "1" шууд 5 рүү
// клампаад, дараа нь "5" залгахад "55"→30 болж хэрэглэгчийн бичсэн тоо өөр рүү үсэрдэг
// байсан) — зөвхөн blur дээр эцсийн хүрээнд оруулна. Хоосон мөр бичихэд зөвшөөрнө (цэвэрлээд
// шинээр бичих боломжтой байх).
function clampInt(str: string, min: number, max: number, fallback: number): number {
  const n = parseInt(str, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function toIntOrFallback(str: string, fallback: number): number {
  const n = parseInt(str, 10);
  return Number.isFinite(n) ? n : fallback;
}

interface NumberFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlurClamp: () => void;
  error?: string;
}

function NumberField({ label, value, onChange, onBlurClamp, error }: NumberFieldProps) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium text-foreground">{label}</label>
      <input
        aria-label={label}
        type="text"
        inputMode="numeric"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "" || /^\d+$/.test(v)) onChange(v);
        }}
        onBlur={onBlurClamp}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      {error && <p className="text-xs text-danger-emphasis">{error}</p>}
    </div>
  );
}

const MODE_HINTS: Record<WordSearchMode, string> = {
  classic: "Хүн бүр бүх үгийг өөрөө хайна. Оноо = олсон үгийн хувь + хурдны бонус.",
  race: "Үгийг анх олсон хүн л авна, бусдад «авагдсан» гэж харагдана. Оноо = авсан үгийн тоо; бүх үг авагдмагц тоглолт дуусна.",
};

const WORD_SOURCE_LABELS: Record<WordSearchWordSource, string> = {
  bank: "Үгийн сангаас",
  collect: "Оролцогчдоос цуглуулах",
};
const WORD_SOURCE_HINTS: Record<WordSearchWordSource, string> = {
  bank: "Сонгосон ангиллаас санамсаргүй үг сонгож тор шууд үүснэ.",
  collect: "Оролцогч бүр таны заасан тооны үг илгээнэ. Та үгсийг хянаж зөвшөөрөөд тор үүсгэнэ.",
};

export function PuzzleForm({ categories, units, positions, users }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  const [title, setTitle] = useState("");
  const [gridRowsStr, setGridRowsStr] = useState("15");
  const [gridColsStr, setGridColsStr] = useState("15");
  const [language, setLanguage] = useState<WordSearchLanguage>("mn");
  const [mode, setMode] = useState<WordSearchMode>("classic");
  const [wordSource, setWordSource] = useState<WordSearchWordSource>("bank");
  const [collectionClosesAt, setCollectionClosesAt] = useState("");
  const [collectMinStr, setCollectMinStr] = useState(String(COLLECT_MIN_PER_USER));
  const [collectMaxStr, setCollectMaxStr] = useState(String(COLLECT_MAX_PER_USER));
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [wordCountStr, setWordCountStr] = useState("15");
  const [registrationOpensAt, setRegistrationOpensAt] = useState("");
  const [registrationClosesAt, setRegistrationClosesAt] = useState("");
  const [joinAsParticipant, setJoinAsParticipant] = useState(true);
  const [audienceType, setAudienceType] = useState<QuizAudienceType>("all");
  const [targetIds, setTargetIds] = useState<string[]>([]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");

  const recommendedMax = useMemo(
    () => estimateMaxWordCount(toIntOrFallback(gridRowsStr, 15), toIntOrFallback(gridColsStr, 15), ASSUMED_AVG_WORD_LENGTH),
    [gridRowsStr, gridColsStr],
  );

  function toggleCategory(cat: string) {
    setSelectedCategories((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]));
  }

  function handleSubmit() {
    setErrors({});
    setServerError("");
    const gridRows = clampInt(gridRowsStr, 5, 30, 15);
    const gridCols = clampInt(gridColsStr, 5, 30, 15);
    const wordCount = clampInt(wordCountStr, 3, 100, 15);
    const collectMinWords = clampInt(collectMinStr, COLLECT_LIMIT_FLOOR, COLLECT_LIMIT_CEIL, COLLECT_MIN_PER_USER);
    const collectMaxWords = clampInt(collectMaxStr, COLLECT_LIMIT_FLOOR, COLLECT_LIMIT_CEIL, COLLECT_MAX_PER_USER);
    setCollectMinStr(String(collectMinWords));
    setCollectMaxStr(String(collectMaxWords));
    if (wordSource === "collect" && collectMinWords > collectMaxWords) {
      setErrors({ collectMaxWords: "Дээд тоо доод тооноос багагүй байна." });
      return;
    }
    setGridRowsStr(String(gridRows));
    setGridColsStr(String(gridCols));
    setWordCountStr(String(wordCount));

    start(async () => {
      const res = await createPuzzle({
        title, gridRows, gridCols, language, mode, wordSource, collectionClosesAt, collectMinWords, collectMaxWords,
        categories: selectedCategories, wordCount,
        registrationOpensAt, registrationClosesAt, joinAsParticipant, audienceType, targetIds,
      });
      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        setServerError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(wordSource === "collect"
        ? "Үүслээ. Хамрагдах ажилтнуудад үг илгээх урилга очлоо."
        : `${res.data.placedCount}/${res.data.totalWords} үг багтлаа.`);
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
          {errors.title && <p className="text-xs text-danger-emphasis">{errors.title}</p>}
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-foreground">Тоглоомын горим</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {WORDSEARCH_MODE.map((md) => (
              <label
                key={md}
                className={`flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm transition-colors ${
                  mode === md ? "border-primary bg-primary/5" : "border-input bg-background hover:bg-muted"
                }`}
              >
                <input
                  type="radio"
                  name="wordsearch-mode"
                  value={md}
                  checked={mode === md}
                  onChange={() => setMode(md)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span>
                  <span className="block font-medium text-foreground">{WORDSEARCH_MODE_LABELS[md]}</span>
                  <span className="block text-xs text-muted-foreground">{MODE_HINTS[md]}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Үүсгэсний дараа горимыг өөрчлөх боломжгүй.</p>
        </fieldset>

        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-foreground">Үгийн эх сурвалж</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {WORDSEARCH_WORD_SOURCE.map((src) => (
              <label
                key={src}
                className={`flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm transition-colors ${
                  wordSource === src ? "border-primary bg-primary/5" : "border-input bg-background hover:bg-muted"
                }`}
              >
                <input
                  type="radio"
                  name="wordsearch-word-source"
                  value={src}
                  checked={wordSource === src}
                  onChange={() => setWordSource(src)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span>
                  <span className="block font-medium text-foreground">{WORD_SOURCE_LABELS[src]}</span>
                  <span className="block text-xs text-muted-foreground">{WORD_SOURCE_HINTS[src]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Хэл</label>
          <select
            aria-label="Хэл"
            value={language}
            onChange={(e) => setLanguage(e.target.value as WordSearchLanguage)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {WORDSEARCH_LANGUAGE.map((l) => (
              <option key={l} value={l}>{WORDSEARCH_LANGUAGE_LABELS[l]}</option>
            ))}
          </select>
        </div>

        {wordSource === "collect" ? (<>
          <div className="space-y-1.5">
            <span className="text-sm font-medium text-foreground">Оролцогч бүрийн илгээх үгийн тоо</span>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground" htmlFor="collect-min-words">Хамгийн багадаа (заавал)</label>
                <input
                  id="collect-min-words"
                  type="number"
                  inputMode="numeric"
                  min={COLLECT_LIMIT_FLOOR}
                  max={COLLECT_LIMIT_CEIL}
                  value={collectMinStr}
                  onChange={(e) => setCollectMinStr(e.target.value)}
                  aria-invalid={!!errors.collectMinWords}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                {errors.collectMinWords && <p className="text-xs text-danger-emphasis">{errors.collectMinWords}</p>}
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground" htmlFor="collect-max-words">Хамгийн ихдээ</label>
                <input
                  id="collect-max-words"
                  type="number"
                  inputMode="numeric"
                  min={COLLECT_LIMIT_FLOOR}
                  max={COLLECT_LIMIT_CEIL}
                  value={collectMaxStr}
                  onChange={(e) => setCollectMaxStr(e.target.value)}
                  aria-invalid={!!errors.collectMaxWords}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                {errors.collectMaxWords && <p className="text-xs text-danger-emphasis">{errors.collectMaxWords}</p>}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {COLLECT_LIMIT_FLOOR}–{COLLECT_LIMIT_CEIL} хооронд. Хоёр тоо тэнцүү бол оролцогч яг тэр тооны үг илгээнэ;
              ялгаатай бол доод тоо нь заавал, үлдсэн нь нэмэлт.
            </p>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor="collection-closes-at">
              Үг илгээх дуусах хугацаа (заавал биш)
            </label>
            <input
              id="collection-closes-at"
              type="datetime-local"
              value={collectionClosesAt}
              onChange={(e) => setCollectionClosesAt(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors.collectionClosesAt && <p className="text-xs text-danger-emphasis">{errors.collectionClosesAt}</p>}
            <p className="text-xs text-muted-foreground">
              Хугацаа дуусахад илгээх боломж хаагдана. Торын хэмжээг үг цуглуулсны дараа, зөвшөөрсөн үгийн тоо, уртаар санал болгоно.
            </p>
          </div>
        </>) : (<>
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Ангилал</label>
          {categories.length === 0 ? (
            <p className="text-xs text-muted-foreground">Сан хоосон байна — эхлээд "Үгийн сан" хэсэгт үг нэмнэ үү.</p>
          ) : (
            <div className="max-h-48 overflow-y-auto rounded-md border border-input bg-background p-2 space-y-1">
              {categories.map((c) => (
                <label key={c} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedCategories.includes(c)}
                    onChange={() => toggleCategory(c)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <span className="text-foreground">{c}</span>
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {selectedCategories.length === 0
              ? "Ямар ч ангилал сонгоогүй бол БҮХ ангиллаас сонгоно."
              : `${selectedCategories.length} ангилал сонгогдсон.`}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <NumberField
            label="Мөрийн тоо"
            value={gridRowsStr}
            onChange={setGridRowsStr}
            onBlurClamp={() => setGridRowsStr(String(clampInt(gridRowsStr, 5, 30, 15)))}
            error={errors.gridRows}
          />
          <NumberField
            label="Баганын тоо"
            value={gridColsStr}
            onChange={setGridColsStr}
            onBlurClamp={() => setGridColsStr(String(clampInt(gridColsStr, 5, 30, 15)))}
            error={errors.gridCols}
          />
          <NumberField
            label="Олох үгийн тоо"
            value={wordCountStr}
            onChange={setWordCountStr}
            onBlurClamp={() => setWordCountStr(String(clampInt(wordCountStr, 3, 100, 15)))}
            error={errors.wordCount}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Мөр, багана 5-30, олох үгийн тоо 3-100 хооронд байна (гарснаас гарахад автоматаар засагдана).
          Энэ хэмжээнд ойролцоогоор <strong>{recommendedMax}</strong> үг хүртэл сайн байрлана (дундаж
          7 үсэгтэй үгээр тооцов). Илүү сонговол зарим үг байрлуулах зай олдохгүй алгасагдаж болно.
        </p>
        </>)}
      </div>

      {wordSource === "bank" && (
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
      )}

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

      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={joinAsParticipant}
            onChange={(e) => setJoinAsParticipant(e.target.checked)}
            className="h-4 w-4 rounded border-input accent-primary"
          />
          Би энэ тэмцээнд оролцоно
        </label>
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
