// Үгийн normalize + шалгалт — CRUD action болон Excel импорт хоёулаа дуудна.
// Crossword-оос ялгаатай: хэлээс (mn/en) хамааран өөр цагаан толгойгоор шалгана.
// mn: зөвхөн кирилл, en: зөвхөн латин (тоо, тэмдэгт зөвшөөрөгдөхгүй); олон үгтэй
// үгийг (зай, зураас) том үсэглэж, зай/тэмдэгт устгаж normalized хэлбэрт оруулна.

import type { WordSearchLanguage } from "@/db/schema/wordsearch";

const CYRILLIC_ONLY_RE = /^[А-ЯЁӨҮа-яёөү\s-]+$/;
const LATIN_ONLY_RE    = /^[A-Za-z\s-]+$/;
const MIN_NORMALIZED_LENGTH = 2;

export type WordValidation =
  | { ok: true; normalized: string }
  | { ok: false; reason: string };

/** Ангиллын нэрийг цэвэрлэнэ (trim + дотоод олон зайг нэгтгэнэ) — санамсаргүй зайн
 *  ялгаанаас болж "Ан амьтан" / "Ан  амьтан" хоёр тусдаа ангилал болохоос сэргийлнэ.
 *  Том/жижиг үсгийн ялгааг ХАДГАЛНА (хэрэглэгчийн бичсэн хэлбэрээр харагдана) —
 *  давхардал шалгах харьцуулалт (dupKey) тусад нь toLocaleLowerCase ашиглана. */
export function canonicalizeCategory(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function normalizeWord(raw: string, language: WordSearchLanguage): string {
  const upper = raw.toUpperCase();
  return language === "mn"
    ? upper.replace(/[^А-ЯЁӨҮ]/g, "")
    : upper.replace(/[^A-Z]/g, "");
}

export function validateWord(raw: string, language: WordSearchLanguage): WordValidation {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, reason: "Үг хоосон байна." };

  const alphabetOk = language === "mn"
    ? CYRILLIC_ONLY_RE.test(trimmed)
    : LATIN_ONLY_RE.test(trimmed);
  if (!alphabetOk) {
    return {
      ok: false,
      reason: language === "mn"
        ? "Үг зөвхөн кирилл үсгээс бүрдэх ёстой (тоо, тэмдэгт зөвшөөрөгдөхгүй)."
        : "Үг зөвхөн латин үсгээс бүрдэх ёстой (тоо, тэмдэгт зөвшөөрөгдөхгүй).",
    };
  }

  const normalized = normalizeWord(trimmed, language);
  if (normalized.length < MIN_NORMALIZED_LENGTH) {
    return { ok: false, reason: `Үг хамгийн багадаа ${MIN_NORMALIZED_LENGTH} үсэгтэй байх ёстой.` };
  }
  return { ok: true, normalized };
}
