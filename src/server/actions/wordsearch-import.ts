"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { wordsearchWords } from "@/db/schema/wordsearch";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import type { ActionResult } from "./types";
import { isLegacyXls, readFirstSheet } from "@/lib/excel/read-sheet";
import {
  parseWordSearchWorkbook,
  dupKey,
  IMPORT_MAX_ROWS,
  IMPORT_MAX_ERRORS,
  type ParseResult,
  type RowError,
} from "@/lib/wordsearch/import-parse";

const MAX_BYTES = 10 * 1024 * 1024;

// ── File type guard (magic bytes — MIME is not trusted) ────────────
// xlsx (OOXML) = ZIP: "PK\x03\x04".  xls (OLE2 compound) = D0 CF 11 E0 A1 B1 1A E1.
async function sniffExcel(file: File): Promise<boolean> {
  const buf = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b &&
    (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
  const isOle2 =
    buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0 &&
    buf[4] === 0xa1 && buf[5] === 0xb1 && buf[6] === 0x1a && buf[7] === 0xe1;
  return isZip || isOle2;
}

// ── Shared read + parse (used by both preview and commit) ──────────
type ReadResult =
  | { ok: false; error: string }
  | { ok: true; parse: ParseResult };

async function readAndParse(formData: FormData, orgId: string): Promise<ReadResult> {
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { ok: false, error: "Excel файл сонгоогүй байна." };
  if (file.size > MAX_BYTES)    return { ok: false, error: "Файлын хэмжээ 10MB-аас хэтрэхгүй байх ёстой." };
  if (!(await sniffExcel(file))) return { ok: false, error: "Excel (.xlsx) файл биш байна." };

  // Read the first sheet as an array-of-arrays (exceljs — DEP-004 / D-35).
  if (isLegacyXls(new Uint8Array(await file.slice(0, 8).arrayBuffer()))) {
    return { ok: false, error: "Хуучин .xls формат дэмжигдэхгүй. Excel-ээр .xlsx болгож хадгалаад дахин оруулна уу." };
  }
  const sheet = await readFirstSheet(await file.arrayBuffer(), { maxRows: 1_000 });
  if (!sheet.ok) {
    const error =
      sheet.reason === "no-sheet"  ? "Excel-д хуудас олдсонгүй." :
      sheet.reason === "too-large" ? "Файл хэт том эсвэл хэт олон мөр/баганатай байна. Файлыг хуваан импортлоно уу." :
                                     "Excel файлыг уншиж чадсангүй.";
    return { ok: false, error };
  }
  const aoa = sheet.rows;

  // Load existing (category,language,wordNormalized) keys (dup warning).
  const existing = await db
    .select({
      category:       wordsearchWords.category,
      language:       wordsearchWords.language,
      wordNormalized: wordsearchWords.wordNormalized,
    })
    .from(wordsearchWords)
    .where(eq(wordsearchWords.organizationId, orgId));
  const existingKeys = new Set(existing.map((r) => dupKey(r.category, r.language, r.wordNormalized)));

  const parse = parseWordSearchWorkbook(aoa, { existingKeys });
  return { ok: true, parse };
}

// ── Preview ────────────────────────────────────────────────────────

export type ImportPreview = {
  totalRows:            number;
  validCount:           number;
  errorCount:           number;
  errors:               RowError[]; // capped to IMPORT_MAX_ERRORS
  duplicateInBankCount: number;
  duplicateInFileCount: number;
};

export async function previewWordSearchImport(formData: FormData): Promise<ActionResult<ImportPreview>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    const res = await readAndParse(formData, orgId);
    if (!res.ok) return { ok: false, error: res.error };
    const { parse } = res;
    if (parse.fileError) return { ok: false, error: parse.fileError };
    // Mirror the commit-side guard so the user isn't shown a valid preview then rejected.
    if (parse.totalRows > IMPORT_MAX_ROWS)
      return { ok: false, error: `Мөрийн тоо ${IMPORT_MAX_ROWS}-аас хэтрэхгүй байх ёстой.` };

    return {
      ok: true,
      data: {
        totalRows:            parse.totalRows,
        validCount:           parse.rows.length,
        errorCount:           parse.errors.length,
        errors:               parse.errors.slice(0, IMPORT_MAX_ERRORS),
        duplicateInBankCount: parse.duplicateInBankCount,
        duplicateInFileCount: parse.duplicateInFileCount,
      },
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Файл боловсруулахад алдаа гарлаа." };
  }
}

// ── Commit ─────────────────────────────────────────────────────────

export async function commitWordSearchImport(
  formData: FormData,
): Promise<ActionResult<{ imported: number; skipped: number }>> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    // Re-read + re-validate the file server-side — never trust client-parsed rows.
    const res = await readAndParse(formData, orgId);
    if (!res.ok) return { ok: false, error: res.error };
    const { parse } = res;
    if (parse.fileError) return { ok: false, error: parse.fileError };
    if (parse.totalRows > IMPORT_MAX_ROWS)
      return { ok: false, error: `Мөрийн тоо ${IMPORT_MAX_ROWS}-аас хэтрэхгүй байх ёстой.` };
    if (parse.rows.length === 0)
      return { ok: false, error: "Импортлох боломжтой зөв мөр алга." };

    // Нэг batch INSERT (500 мөр хүртэл — параметрийн тоо PG-ийн 65535 таазаас хол).
    // onConflictDoNothing нь wordsearch_words_org_cat_lang_word_uniq constraint дээр
    // тулгуурлан "санд аль хэдийн байгаа" мөрийг чимээгүй алгасна (dup warning-той нийцнэ).
    const inserted = await db
      .insert(wordsearchWords)
      .values(parse.rows.map((row) => ({
        organizationId: orgId,
        category:       row.category,
        language:       row.language,
        word:           row.word,
        wordNormalized: row.wordNormalized,
        createdBy:      session.user.id,
      })))
      .onConflictDoNothing({
        target: [
          wordsearchWords.organizationId,
          wordsearchWords.category,
          wordsearchWords.language,
          wordsearchWords.wordNormalized,
        ],
      })
      .returning({ id: wordsearchWords.id });

    const imported = inserted.length;
    const skipped  = parse.errors.length + (parse.rows.length - imported);

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "wordsearch_word.imported",
      targetType:     "wordsearch_word",
      summary:        `Excel-ээс ${imported} үг импортлов${skipped > 0 ? ` (${skipped} алгаслаа)` : ""}.`,
    });

    revalidatePath("/wordsearch/bank");
    return { ok: true, data: { imported, skipped } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Импорт хийхэд алдаа гарлаа." };
  }
}
