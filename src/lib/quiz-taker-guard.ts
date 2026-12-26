// ── Тест өгөгч (quiz:take) хандалтын хумилт — НЭГ ЭХ СУРВАЛЖ ─────────────
// ЗӨВХӨН тест өгөх эрхтэй (өөр ямар ч эрхгүй) хэрэглэгчийг системийн зөвхөн
// "Миний тест" (/quiz) хэсэгт хязгаарлана. Route хамгаалалт (guarded layout) болон
// sidebar collapse ХОЁУЛАА энэ ганц файлыг ашиглана (тууштай, санамсаргүй цоорхойгүй).

/** Тест өгөх эрхийн түлхүүр (шинэ, зорилготой — role-д автоматаар олгогдохгүй). */
export const QUIZ_TAKE_PERM = "quiz:take";

/** Зориулалтын role-ийн стандарт нэр — seed / default-roles / backfill бүгд энэ константыг ашиглана. */
export const QUIZ_TAKER_ROLE_NAME = "Тест өгөгч";

/**
 * Хэрэглэгч ЗӨВХӨН тест өгөгч мөн эсэх — эрхийн ЖАГСААЛТААР шийднэ (role нэрнээс үл хамаарна).
 *
 * Зарчим: "хэрэв ганцхан quiz:take эрхтэй бол хязгаарлагдана".
 *  - super-admin ("*") ХЭЗЭЭ Ч хумигдахгүй.
 *  - Администратор энэ хэрэглэгчид дараа НЭМЭЛТ эрх (жишээ chat:use) өгвөл — тэрээр
 *    энэ горимоос ГАРЧ, ердийн (guarded) gate-д шилжинэ. Илүү эрхтэй болсон тул зөв зан үйл.
 */
export function isQuizTakerOnly(permissions: string[]): boolean {
  if (permissions.includes("*")) return false;
  if (!permissions.includes(QUIZ_TAKE_PERM)) return false;
  return permissions.every((p) => p === QUIZ_TAKE_PERM);
}

/**
 * quiz:take-only хэрэглэгчид зөвшөөрөгдөх зам (allowlist).
 *  - /quiz болон дэд зам  → тест өгөх / дүн / тайлан.
 *  - /notifications       → header хонхны мэдэгдэл (тест оногдсон г.м).
 *  - /my-profile          → өөрийн профайл. ЗОРИУДААР зөвшөөрсөн (хаагдаагүй биш) —
 *                           тест өгөгч ч өөрийн үйлчилгээний хуудсанд хандах ёстой.
 *                           Хуудас нь өөрийн session-аар хамгаалагдсан, зөвхөн ӨӨРИЙН
 *                           дата харуулна, ямар ч нэмэлт дата эрх олгодоггүй.
 *  - /forbidden           → gate-ийн алдаанаас хэрэглэгч гацахгүй, ойлгомжтой мессеж харна.
 *  - /module-disabled     → RM-23: унтраалттай модулийн (жишээ crossword) тоглох холбоос дарахад.
 *  - /crossword/[id]/play, /crossword/attempts/[id] → "Миний тест"-эд нэгтгэсэн үгийн
 *                           сүлжээ тоглох/үр дүн (Crossword Үе 3). ЗОРИУДААР НАРИЙН
 *                           pattern — /crossword/manage, /crossword/bank (admin) руу
 *                           энэ хэрэглэгч ХЭЗЭЭ Ч нэвтрэх ёсгүй тул `/crossword/`-г бүхэлд
 *                           нь зөвшөөрөхгүй.
 *  - /wordsearch/[id]/play, /wordsearch/attempts/[id] → адил зарчим (Word Search Үе 3) —
 *                           /wordsearch/manage, /wordsearch/bank (admin) хумигдсан хэвээр.
 *
 * ТЭМДЭГЛЭЛ: /change-password нь (app)-аас ГАДНА, тусдаа (change-password) route бүлэгт
 * байрладаг тул аль ч gate хүрдэггүй (үргэлж нээлттэй) — энд бичих шаардлагагүй.
 */
const CROSSWORD_PLAY_PATH_RE = /^\/crossword\/[^/]+\/play(\/.*)?$/;
const CROSSWORD_ATTEMPT_PATH_RE = /^\/crossword\/attempts\/[^/]+$/;
const WORDSEARCH_PLAY_PATH_RE = /^\/wordsearch\/[^/]+\/play(\/.*)?$/;
const WORDSEARCH_ATTEMPT_PATH_RE = /^\/wordsearch\/attempts\/[^/]+$/;

export function isQuizTakerAllowedPath(pathname: string): boolean {
  return (
    pathname === "/quiz" ||
    pathname.startsWith("/quiz/") ||
    pathname === "/notifications" ||
    pathname === "/notifications/settings" || // өөрийн утасны мэдэгдэл
    pathname === "/my-profile" ||
    pathname === "/forbidden" ||
    pathname === "/module-disabled" || // RM-23: унтраалттай модулийн зам (crossword/wordsearch) — /quiz руу буцаахгүй
    CROSSWORD_PLAY_PATH_RE.test(pathname) ||
    CROSSWORD_ATTEMPT_PATH_RE.test(pathname) ||
    WORDSEARCH_PLAY_PATH_RE.test(pathname) ||
    WORDSEARCH_ATTEMPT_PATH_RE.test(pathname)
  );
}
