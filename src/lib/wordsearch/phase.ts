// Word Search-ийн "фаз" (registration/playing) — цорын ганц эх сурвалж.
// src/lib/crossword/phase.ts-тэй ЯГ ИЖИЛ логик — ЭРХ МЭДЭЛТЭЙ шалгалт (startWordSearchAttempt/
// joinWordSearch/startWordSearchPlay) үргэлж СЕРВЕРТ, шинэ (fresh) огноогоор дахин тооцоологдоно.
// getMyWordSearches серверээс тооцоод клиентэд дамжуулдаг нь сервер/клиент цаг зөрөхөөс
// сэргийлэх зорилготой. Клиент тал (MyWordSearchList/PuzzleDetailClient) зөвхөн ТОВЧНЫ
// ХАРАГДАЦ (декоратив UX) тооцоход энэ функцийг дуудна — эцсийн шийдвэрийг сервер action
// дахин баталгаажуулна.

export type WordSearchPhase = "collecting" | "draft" | "registration_not_started" | "registration" | "playing" | "closed";

export function computeWordSearchPhase(
  status: string,
  registrationOpensAt: Date | null,
  registrationClosesAt: Date | null,
  now: Date = new Date(),
): WordSearchPhase {
  if (status === "closed") return "closed";
  if (status === "collecting") return "collecting"; // RM-10: words are still being collected
  if (status === "draft") return "draft";
  if (registrationOpensAt && now < registrationOpensAt) return "registration_not_started";
  if (registrationClosesAt && now >= registrationClosesAt) return "playing";
  return "registration";
}
