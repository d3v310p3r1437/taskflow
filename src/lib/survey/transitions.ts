// Судалгааны төлөв шилжилтийн серверийн шалгалт — survey.ts (publishSurvey/closeSurvey)-аас
// гаргасан. Алдаа байвал мессеж, зөвшөөрөгдвөл null.

export function publishSurveyStatusError(status: string): string | null {
  if (status !== "draft") return "Зөвхөн ноорог судалгааг нийтлэх боломжтой.";
  return null;
}

export function closeSurveyStatusError(status: string): string | null {
  if (status === "closed") return "Судалгаа аль хэдийн хаагдсан байна.";
  // Q-49 / SURV-004: draft → closed is not a transition (draft → published → closed)
  if (status === "draft") return "Нийтлээгүй судалгааг хаах боломжгүй.";
  return null;
}
