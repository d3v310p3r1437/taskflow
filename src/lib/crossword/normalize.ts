// Хариултын normalize + шалгалт — CRUD action болон Excel импорт хоёулаа дуудна.
// Хариулт зөвхөн кирилл үсгээс бүрдэнэ (тоо, тэмдэгт зөвшөөрөгдөхгүй); олон үгтэй
// хариултыг (зай, зураас) том үсэглэж, зай/тэмдэгт устгаж normalized хэлбэрт оруулна.

const CYRILLIC_ONLY_RE = /^[А-ЯЁӨҮа-яёөү\s-]+$/;
const MIN_NORMALIZED_LENGTH = 2;

export type AnswerValidation =
  | { ok: true; normalized: string }
  | { ok: false; reason: string };

export function normalizeAnswer(raw: string): string {
  return raw.toUpperCase().replace(/[^А-ЯЁӨҮ]/g, "");
}

export function validateAnswer(raw: string): AnswerValidation {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, reason: "Хариулт хоосон байна." };
  if (!CYRILLIC_ONLY_RE.test(trimmed)) {
    return {
      ok: false,
      reason: "Хариулт зөвхөн кирилл үсгээс бүрдэх ёстой (тоо, тэмдэгт зөвшөөрөгдөхгүй).",
    };
  }
  const normalized = normalizeAnswer(trimmed);
  if (normalized.length < MIN_NORMALIZED_LENGTH) {
    return { ok: false, reason: `Хариулт хамгийн багадаа ${MIN_NORMALIZED_LENGTH} үсэгтэй байх ёстой.` };
  }
  return { ok: true, normalized };
}
