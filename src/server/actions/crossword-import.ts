"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { crosswordQuestions } from "@/db/schema/crossword";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import type { ActionResult } from "./types";
import { isLegacyXls, readFirstSheet } from "@/lib/excel/read-sheet";
import {
  parseCrosswordWorkbook,
  IMPORT_MAX_ROWS,
  IMPORT_MAX_ERRORS,
  type ParseResult,
  type RowError,
} from "@/lib/crossword/import-parse";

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

  // Load existing normalized answers (dup warning).
  const existing = await db
    .select({ answerNormalized: crosswordQuestions.answerNormalized })
    .from(crosswordQuestions)
    .where(eq(crosswordQuestions.organizationId, orgId));
  const existingNormalizedAnswers = new Set(existing.map((r) => r.answerNormalized));

  const parse = parseCrosswordWorkbook(aoa, { existingNormalizedAnswers });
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

export async function previewCrosswordImport(formData: FormData): Promise<ActionResult<ImportPreview>> {
  try {
    await requirePermission("crossword:manage");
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
        totalRows:      parse.totalRows,
        validCount:     parse.rows.length,
        errorCount:     parse.errors.length,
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

export async function commitCrosswordImport(
  formData: FormData,
): Promise<ActionResult<{ imported: number; skipped: number }>> {
  try {
    const session = await requirePermission("crossword:manage");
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

    const imported = await db.transaction(async (tx) => {
      let count = 0;
      for (const row of parse.rows) {
        await tx.insert(crosswordQuestions).values({
          organizationId:   orgId,
          categoryId:       null,
          question:         row.question,
          answer:           row.answer,
          answerNormalized: row.answerNormalized,
          createdBy:        session.user.id,
        });
        count++;
      }
      return count;
    });

    const skipped = parse.errors.length;

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "crossword_question.imported",
      targetType:     "crossword_question",
      summary:        `Excel-ээс ${imported} асуулт импортлов${skipped > 0 ? ` (${skipped} алгаслаа)` : ""}.`,
    });

    revalidatePath("/crossword/bank");
    return { ok: true, data: { imported, skipped } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Импорт хийхэд алдаа гарлаа." };
  }
}
