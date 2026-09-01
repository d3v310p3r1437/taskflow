// Crossword-ийн "фаз" (registration/playing) — цорын ганц эх сурвалж. ЭРХ МЭДЭЛТЭЙ шалгалт
// (startCrosswordAttempt/joinCrossword/startCrosswordPlay) үргэлж СЕРВЕРТ, шинэ (fresh)
// огноогоор дахин тооцоологдоно. getMyCrosswords серверээс тооцоод клиентэд дамжуулдаг нь
// сервер/клиент цаг зөрөхөөс сэргийлэх зорилготой (MyCrosswordList). CrosswordDetailClient
// зөвхөн ТОВЧНЫ ХАРАГДАЦ (декоратив UX) тооцоход энэ функцийг клиент талд ч дуудна —
// бодит зөвшөөрөл барих ёсгүй, эцсийн шийдвэрийг сервер action дахин баталгаажуулна.

export type CrosswordPhase = "draft" | "registration_not_started" | "registration" | "playing" | "closed";

export function computeCrosswordPhase(
  status: string,
  registrationOpensAt: Date | null,
  registrationClosesAt: Date | null,
  now: Date = new Date(),
): CrosswordPhase {
  if (status === "closed") return "closed";
  if (status === "draft") return "draft";
  if (registrationOpensAt && now < registrationOpensAt) return "registration_not_started";
  if (registrationClosesAt && now >= registrationClosesAt) return "playing";
  return "registration";
}
